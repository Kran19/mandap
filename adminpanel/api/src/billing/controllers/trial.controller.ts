import { Controller, Post, Body, Param, UseGuards, Request, BadRequestException, ConflictException, Inject, Logger } from '@nestjs/common';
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
  ) {}

  @Post(':organizationId/setup')
  @UseGuards(OrgRoleGuard)
  @RequireOrgRole(MembershipRole.OWNER)
  async setupTrial(
    @Request() req: any,
    @Param('organizationId') organizationId: string,
    @Body() dto: SetupTrialDto,
  ) {
    try {
      const { planId, identityReference, idempotencyKey } = dto;
      const userId = req.user.id;
      const user = await this.prisma.user.findUnique({ where: { id: userId } });

      if (!user) {
        throw new BadRequestException('User not found');
      }

      // Check basic prereqs: user must have phone or email
      if (!user.phone && !user.email) {
        throw new BadRequestException('Contact verification required');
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

      // 2. Normalize and hash
      const emailNormalizedHash = user.email ? this.trialEligibility.hashIdentity(this.trialEligibility.normalizeEmail(user.email)) : null;
      const mobileNormalizedHash = user.phone ? this.trialEligibility.hashIdentity(this.trialEligibility.normalizeMobile(user.phone)) : null;
      const identityReferenceHash = identityReference ? this.trialEligibility.hashIdentity(identityReference) : null;

      // 3. Enforce Trial Eligibility (Anti-Abuse)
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

    // 5. Create Pending TrialSetup using configured trial duration
    const defaultTrialDays = await this.appSettingsService.getDefaultFreeTrialDays();
    const effectiveTrialDays =
      plan.trialDays && plan.trialDays > 0 ? plan.trialDays : defaultTrialDays;

    const expiresAt = new Date();
    expiresAt.setHours(expiresAt.getHours() + 1); // 1 hour for checkout

    // Razorpay subscription starts after configured free trial days
    const trialStartAt = new Date();
    trialStartAt.setDate(trialStartAt.getDate() + effectiveTrialDays);

    let providerSubscription;
    const providerPlanId = plan.monthlyProviderPlanId || 'plan_mock_monthly';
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
        status: 'PENDING_AUTHORIZATION',
        trialStartAt,
      };

      await tx.idempotencyRecord.create({
        data: {
          organizationId,
          userId,
          endpoint,
          idempotencyKey,
          requestHash,
          responseStatus: 200,
          responseBody: body,
          expiresAt: new Date(Date.now() + 24 * 60 * 60 * 1000), // 24 hours
        }
      });

      // Automatically activate trial for mock/staging plans
      await this.subscriptionsService.establishTrial(tx, providerSubscription.id, effectiveTrialDays);

      return body;
    });

      return responseBody;
    } catch (error) {
      this.logger.error('SETUP TRIAL ERROR', error instanceof Error ? error.stack : String(error));
      throw error;
    }
  }
}
