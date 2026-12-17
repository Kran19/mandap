import { Injectable, Optional } from '@nestjs/common';
import { PrismaService } from '../../prisma.service.js';
import { SubscriptionsService } from './subscriptions.service.js';
import { AppSettingsService } from './app-settings.service.js';
import { SubscriptionStatus } from '@prisma/client';
import {
  DEFAULT_FREE_TRIAL_DAYS,
  resolveSubscriptionSummary,
} from '../utils/ist-trial.util.js';

@Injectable()
export class EntitlementService {
  constructor(
    private prisma: PrismaService,
    private subscriptionsService: SubscriptionsService,
    @Optional() private readonly appSettingsService?: AppSettingsService,
  ) { }

  /**
   * Retrieves the active subscription, handling lazy expiration of ended TRIALING/ACTIVE
   * or PAST_DUE subscriptions whose grace period has ended.
   */
  private async getValidSubscription(organizationId: string) {
    const subscription = await this.prisma.subscription.findFirst({
      where: {
        organizationId,
        status: { in: [SubscriptionStatus.ACTIVE, SubscriptionStatus.PAST_DUE, SubscriptionStatus.TRIALING] },
      },
      orderBy: { updatedAt: 'desc' },
      include: { plan: { include: { features: true, limits: true } } },
    });

    if (!subscription) return null;

    const now = new Date();

    if (subscription.status === SubscriptionStatus.PAST_DUE) {
      if (!subscription.gracePeriodEndsAt || subscription.gracePeriodEndsAt < now) {
        await this.prisma.$transaction(async (tx) => {
          await this.subscriptionsService.expire(tx, subscription.id);
        });
      }
      // Match getApplicationAccess(): PAST_DUE subscriptions do not grant active feature/limit access
      return null;
    }

    if (
      (subscription.status === SubscriptionStatus.TRIALING ||
        subscription.status === SubscriptionStatus.ACTIVE) &&
      subscription.currentPeriodEnd &&
      subscription.currentPeriodEnd.getTime() <= now.getTime()
    ) {
      await this.prisma.$transaction(async (tx) => {
        await this.subscriptionsService.expireIfEnded(tx, subscription.id);
      });
      return null;
    }

    return subscription;
  }

  async hasFeature(organizationId: string, featureKey: string): Promise<boolean> {
    const sub = await this.getValidSubscription(organizationId);
    if (!sub) return false;

    const feature = sub.plan.features.find((f) => f.featureKey === featureKey);
    return feature ? feature.enabled : false;
  }

  async getLimit(organizationId: string, limitKey: string): Promise<number | null> {
    const sub = await this.getValidSubscription(organizationId);
    if (!sub) {
      const access = await this.getApplicationAccess(organizationId);
      if (!access.applicationAccess) {
        return 0;
      }
      return 100;
    }

    const limit = sub.plan.limits.find((l) => l.key === limitKey);
    return limit ? limit.value : 100;
  }

  async getApplicationAccess(organizationId: string) {
    const now = new Date();
    const defaultFreeTrialDays = this.appSettingsService
      ? await this.appSettingsService.getDefaultFreeTrialDays()
      : DEFAULT_FREE_TRIAL_DAYS;
    const latestSub = await this.prisma.subscription.findFirst({
      where: { organizationId },
      orderBy: { updatedAt: 'desc' },
      include: {
        plan: { include: { features: true, limits: true } },
        organization: { select: { name: true } },
      },
    });

    if (latestSub) {
      if (latestSub.status === SubscriptionStatus.PAST_DUE) {
        if (!latestSub.gracePeriodEndsAt || latestSub.gracePeriodEndsAt < now) {
          await this.prisma.$transaction(async (tx) => {
            await this.subscriptionsService.expire(tx, latestSub.id);
          });
          latestSub.status = SubscriptionStatus.EXPIRED;
        }
      } else if (
        (latestSub.status === SubscriptionStatus.TRIALING ||
          latestSub.status === SubscriptionStatus.ACTIVE) &&
        latestSub.currentPeriodEnd &&
        latestSub.currentPeriodEnd.getTime() <= now.getTime()
      ) {
        await this.prisma.$transaction(async (tx) => {
          await this.subscriptionsService.expireIfEnded(tx, latestSub.id);
        });
        latestSub.status = SubscriptionStatus.EXPIRED;
      }

      const summary = resolveSubscriptionSummary({
        userCreatedAt: now,
        organizationId,
        organizationName: latestSub.organization?.name ?? null,
        defaultFreeTrialDays,
        subscription: latestSub,
        now,
      });

      return {
        applicationAccess: summary.applicationAccess,
        subscriptionStatus: summary.subscriptionStatus,
        planId: summary.planId,
        planName: summary.planName,
        currentPeriodEndsAt: summary.currentPeriodEnd?.toISOString() ?? null,
        isFreeTrial: summary.isFreeTrial,
        remainingTrialDays: summary.remainingDays,
        totalTrialDays: summary.totalTrialDays,
        reason: summary.applicationAccess ? null : 'TRIAL_REQUIRED',
      };
    }

    // No subscription record exists yet: fall back to the complimentary free trial
    // ONLY if neither the owner nor this organization has any prior trial claim/subscription.
    const ownerMember = await this.prisma.organizationMember.findFirst({
      where: { organizationId },
      orderBy: [{ role: 'asc' }, { createdAt: 'asc' }],
      include: {
        user: { select: { id: true, createdAt: true } },
        organization: { select: { name: true, createdAt: true } },
      },
    });

    if (!ownerMember?.user) {
      return {
        applicationAccess: false,
        subscriptionStatus: 'NONE',
        planId: null,
        planName: null,
        currentPeriodEndsAt: null,
        isFreeTrial: false,
        remainingTrialDays: 0,
        totalTrialDays: defaultFreeTrialDays,
        reason: 'TRIAL_REQUIRED',
      };
    }

    const ownerUserId = (ownerMember as { userId?: string }).userId ?? ownerMember.user.id;
    const priorClaim = ownerUserId && typeof this.prisma.trialClaim?.findFirst === 'function'
      ? await this.prisma.trialClaim.findFirst({
          where: { OR: [{ userId: ownerUserId }, { organizationId }] },
          select: { id: true },
        })
      : null;
    const priorOwnerOrgSub = ownerUserId && typeof this.prisma.subscription?.findFirst === 'function'
      ? await this.prisma.subscription.findFirst({
          where: {
            organization: {
              members: {
                some: {
                  userId: ownerUserId,
                  role: 'OWNER',
                },
              },
            },
          },
          select: { id: true },
        })
      : null;

    if (priorClaim || priorOwnerOrgSub) {
      return {
        applicationAccess: false,
        subscriptionStatus: SubscriptionStatus.EXPIRED,
        planId: null,
        planName: null,
        currentPeriodEndsAt: null,
        isFreeTrial: false,
        remainingTrialDays: 0,
        totalTrialDays: defaultFreeTrialDays,
        reason: 'TRIAL_EXPIRED',
      };
    }

    const orgCreatedAt = ownerMember.organization?.createdAt;
    const effectiveCreatedAt =
      orgCreatedAt && orgCreatedAt.getTime() < ownerMember.user.createdAt.getTime()
        ? orgCreatedAt
        : ownerMember.user.createdAt;

    const summary = resolveSubscriptionSummary({
      userCreatedAt: effectiveCreatedAt,
      organizationId,
      organizationName: ownerMember.organization?.name ?? null,
      defaultFreeTrialDays,
      subscription: null,
      now,
    });

    return {
      applicationAccess: summary.applicationAccess,
      subscriptionStatus: summary.subscriptionStatus,
      planId: null,
      planName: summary.planName,
      currentPeriodEndsAt: summary.currentPeriodEnd?.toISOString() ?? null,
      isFreeTrial: summary.isFreeTrial,
      remainingTrialDays: summary.remainingDays,
      totalTrialDays: summary.totalTrialDays,
      reason: summary.applicationAccess ? null : 'TRIAL_EXPIRED',
    };
  }
}
