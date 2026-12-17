import { Controller, Post, Body, Param, UseGuards, Request, BadRequestException, ConflictException, Inject, Logger, Optional } from '@nestjs/common';
import { IsNotEmpty, IsString } from 'class-validator';
import { JwtAuthGuard } from '../../auth/guards/jwt-auth.guard.js';
import { OrgRoleGuard, RequireOrgRole } from '../../auth/guards/org-role.guard.js';
import { MembershipRole } from '@prisma/client';
import { TrialEligibilityService } from '../services/trial-eligibility.service.js';
import { PrismaService } from '../../prisma.service.js';
import type { PaymentProvider } from '../providers/payment-provider.interface.js';
import * as crypto from 'crypto';

import { SubscriptionsService } from '../services/subscriptions.service.js';
import { AppSettingsService } from '../services/app-settings.service.js';
import { Throttle } from '@nestjs/throttler';
import { decryptAadhaar } from '../../utils/aadhaar-crypto.util.js';
import { resolveSubscriptionSummary } from '../utils/ist-trial.util.js';
import { REDIS_CLIENT } from '../../redis/redis.module.js';
import type { Redis } from 'ioredis';

export class SetupTrialDto {
  @IsString()
  @IsNotEmpty()
  planId!: string;

  @IsString()
  @IsNotEmpty()
  identityReference!: string;

  @IsString()
  @IsNotEmpty()
  idempotencyKey!: string;
}

@Controller('billing/trial')
@UseGuards(JwtAuthGuard)
export class TrialController {
  private readonly logger = new Logger(TrialController.name);

  constructor(
    private readonly trialEligibility: TrialEligibilityService,
    private readonly prisma: PrismaService,
    private readonly subscriptionsService: SubscriptionsService,
    private readonly appSettingsService: AppSettingsService,
    @Inject('PAYMENT_PROVIDER') private readonly paymentProvider: PaymentProvider,
    @Optional() @Inject(REDIS_CLIENT) private readonly redis?: Redis,
  ) {}

  @Post(':organizationId/setup')
  @UseGuards(OrgRoleGuard)
  @RequireOrgRole(MembershipRole.OWNER)
  @Throttle({ default: { limit: 5, ttl: 900000 } })
  async setupTrial(
    @Request() req: any,
    @Param('organizationId') organizationId: string,
    @Body() dto: SetupTrialDto,
  ) {
    const lockKey = `trial_setup_lock:${organizationId}`;
    const lockToken = crypto.randomUUID();
    let lockAcquired = false;

    if (this.redis) {
      try {
        const res = await this.redis.set(lockKey, lockToken, 'PX', 15000, 'NX');
        if (res !== 'OK') {
          throw new ConflictException('A trial setup is already in progress for this organization.');
        }
        lockAcquired = true;
      } catch (err) {
        if (err instanceof ConflictException) throw err;
      }
    }

    try {
      const { planId, identityReference, idempotencyKey } = dto;
      const userId = req.user.id;
      const user = await this.prisma.user.findUnique({ where: { id: userId } });

      if (!user) {
        throw new BadRequestException('User not found');
      }

      // Check basic prereqs: user must have verified phone or email
      if (!user.mobileVerifiedAt && !user.emailVerifiedAt) {
        throw new BadRequestException('Please verify your phone or email first.');
      }

      // 1. Idempotency Check (allow genuine network retries before eligibility rejection)
      const endpoint = '/api/v1/billing/trial/setup';
      const requestPayloadString = JSON.stringify({ planId, identityReference });
      const requestHash = crypto.createHash('sha256').update(requestPayloadString).digest('hex');

      const idempotencyRecord = await this.prisma.idempotencyRecord.findUnique({
        where: {
          organizationId_userId_endpoint_idempotencyKey: {
            organizationId,
            userId,
            endpoint,
            idempotencyKey,
          }
        }
      });

      if (idempotencyRecord) {
        if (idempotencyRecord.requestHash !== requestHash) {
          throw new ConflictException('Idempotency key used with different payload');
        }
        if (idempotencyRecord.responseStatus === 200) {
          return idempotencyRecord.responseBody;
        }
        throw new ConflictException('Previous request failed or is still processing');
      }

      // 2. Normalize and hash (prefer server-stored identity over client-supplied reference)
      const emailNormalizedHash = user.email ? this.trialEligibility.hashIdentity(this.trialEligibility.normalizeEmail(user.email)) : null;
      const mobileNormalizedHash = user.phone ? this.trialEligibility.hashIdentity(this.trialEligibility.normalizeMobile(user.phone)) : null;
      const serverIdentity = decryptAadhaar(user.aadhaarNumber);
      const effectiveIdentityRef = serverIdentity || identityReference;
      const identityReferenceHash = effectiveIdentityRef ? this.trialEligibility.hashIdentity(effectiveIdentityRef) : null;

      // 3. Enforce Trial Eligibility & prevent claiming a second trial after complimentary window ends
      const existingOwnerOrOrgSub = await this.prisma.subscription.findFirst({
        where: {
          OR: [
            { organizationId },
            {
              organization: {
                members: {
                  some: {
                    userId,
                    role: MembershipRole.OWNER,
                  },
                },
              },
            },
          ],
        },
        select: { id: true },
      });

      if (existingOwnerOrOrgSub) {
        throw new ConflictException('A subscription or free trial has already been used for this account.');
      }

      const organization = await this.prisma.organization.findUnique({
        where: { id: organizationId },
        select: { createdAt: true },
      });
      const defaultTrialDays = await this.appSettingsService.getDefaultFreeTrialDays();
      const effectiveCreatedAt =
        organization?.createdAt && organization.createdAt.getTime() < user.createdAt.getTime()
          ? organization.createdAt
          : user.createdAt;
      const complimentarySummary = resolveSubscriptionSummary({
        userCreatedAt: effectiveCreatedAt,
        organizationId,
        organizationName: null,
        defaultFreeTrialDays: defaultTrialDays,
        subscription: null,
      });

      if (!complimentarySummary.applicationAccess) {
        throw new ConflictException('Your complimentary free trial has already ended. Please subscribe to a paid plan.');
      }

      const eligibility = await this.trialEligibility.checkEligibility(
        emailNormalizedHash,
        mobileNormalizedHash,
        identityReferenceHash,
        null
      );

      if (!eligibility.eligible) {
        this.logger.warn(`Trial eligibility rejected for user ${userId}: ${eligibility.reason}`);
        throw new ConflictException(eligibility.reason || 'Free trial already claimed');
      }

    // 4. Resolve Plan
    const plan = await this.prisma.plan.findUnique({
      where: { id: planId, status: 'ACTIVE' },
    });
    
    if (!plan) {
      throw new BadRequestException('Invalid plan');
    }

    const activePendingSetup = await this.prisma.trialSetup.findFirst({
      where: {
        organizationId,
        status: 'PENDING',
        expiresAt: { gt: new Date() },
      },
      select: { id: true },
    });
    if (activePendingSetup) {
      throw new ConflictException('A trial setup is already in progress for this organization.');
    }

    // 5. Reserve idempotency record BEFORE calling external payment provider
    const idempotencyExpiresAt = new Date(Date.now() + 24 * 60 * 60 * 1000);
    await this.prisma.idempotencyRecord.create({
      data: {
        organizationId,
        userId,
        endpoint,
        idempotencyKey,
        requestHash,
        status: 'PENDING',
        expiresAt: idempotencyExpiresAt,
      },
    });

    // 6. Create Pending TrialSetup bounded by remaining complimentary trial window
    const requestedTrialDays =
      plan.trialDays && plan.trialDays > 0 ? plan.trialDays : defaultTrialDays;
    const effectiveTrialDays = Math.min(
      requestedTrialDays,
      Math.max(1, complimentarySummary.remainingDays),
    );

    const expiresAt = new Date();
    expiresAt.setHours(expiresAt.getHours() + 1); // 1 hour for checkout

    // Razorpay subscription starts after configured free trial days
    const trialStartAt = new Date();
    trialStartAt.setDate(trialStartAt.getDate() + effectiveTrialDays);

    let providerSubscription;
    const providerPlanId = plan.monthlyProviderPlanId || 'plan_mock_monthly';
    try {
      if (this.paymentProvider?.createSubscription) {
        providerSubscription = await this.paymentProvider.createSubscription({
          planId: providerPlanId,
          totalCount: 1200, // 100 years
          startAt: trialStartAt,
        });
      } else {
        providerSubscription = {
          id: 'sub_mock_' + crypto.randomBytes(6).toString('hex'),
          status: 'created',
          startAt: trialStartAt,
        };
      }
    } catch (providerErr) {
      await this.prisma.idempotencyRecord
        .delete({
          where: {
            organizationId_userId_endpoint_idempotencyKey: {
              organizationId,
              userId,
              endpoint,
              idempotencyKey,
            },
          },
        })
        .catch(() => {});
      throw providerErr;
    }

    const responseBody = await this.prisma.$transaction(async (tx) => {
      const setup = await tx.trialSetup.create({
        data: {
          userId,
          organizationId,
          planId,
          emailNormalizedHash,
          mobileNormalizedHash,
          identityReferenceHash,
          providerSubscriptionId: providerSubscription.id,
          status: 'PENDING',
          expiresAt,
        }
      });

      const body = {
        trialSetupId: setup.id,
        providerSubscriptionId: providerSubscription.id,
        status:
          process.env.NODE_ENV !== 'production' && providerSubscription.id.startsWith('sub_mock_')
            ? 'TRIALING'
            : 'PENDING_AUTHORIZATION',
        trialStartAt,
      };

      await tx.idempotencyRecord.update({
        where: {
          organizationId_userId_endpoint_idempotencyKey: {
            organizationId,
            userId,
            endpoint,
            idempotencyKey,
          },
        },
        data: {
          status: 'COMPLETED',
          responseStatus: 200,
          responseBody: body,
        },
      });

      // Automatically activate trial only for non-production mock subscriptions
      if (process.env.NODE_ENV !== 'production' && providerSubscription.id.startsWith('sub_mock_')) {
        await this.subscriptionsService.establishTrial(tx, providerSubscription.id, effectiveTrialDays);
      }

      return body;
    });

      return responseBody;
    } catch (error) {
      this.logger.error('SETUP TRIAL ERROR', error instanceof Error ? error.stack : String(error));
      throw error;
    } finally {
      if (lockAcquired && this.redis) {
        await this.redis
          .eval(
            `if redis.call("get", KEYS[1]) == ARGV[1] then return redis.call("del", KEYS[1]) else return 0 end`,
            1,
            lockKey,
            lockToken,
          )
          .catch(() => {});
      }
    }
  }
}
