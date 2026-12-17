import { Injectable, ConflictException } from '@nestjs/common';
import { PrismaService } from '../../prisma.service.js';
import { Prisma, SubscriptionStatus, TrialStatus } from '@prisma/client';
import {
  addIstCalendarDays,
  DEFAULT_FREE_TRIAL_DAYS,
  getIstMidnightUtc,
} from '../utils/ist-trial.util.js';

@Injectable()
export class SubscriptionsService {
  constructor(private prisma: PrismaService) { }

  /**
   * Safe activation of a subscription from an order. Should be called inside a transaction.
   */
  async activateSubscription(
    tx: Prisma.TransactionClient,
    organizationId: string,
    planId: string,
    provider: string,
    providerSubscriptionId: string,
    interval: 'monthly' | 'yearly' = 'monthly',
  ) {
    // Check for existing subscription for this org
    let subscription = await tx.subscription.findFirst({
      where: { organizationId },
    });

    const now = new Date();
    const cycleDays = interval === 'yearly' ? 365 : 30;
    const currentPeriodEnd = addIstCalendarDays(now, cycleDays);

    if (!subscription) {
      subscription = await tx.subscription.create({
        data: {
          organizationId,
          planId,
          provider,
          providerSubscriptionId,
          status: SubscriptionStatus.ACTIVE,
          currentPeriodStart: now,
          currentPeriodEnd: currentPeriodEnd,
        },
      });

      await this.createEvent(tx, subscription.id, 'ACTIVATED', null, SubscriptionStatus.ACTIVE);
    } else {
      const previousStatus = subscription.status;

      // Idempotency: already active for the same plan? No-op.
      // Wait, we need to handle renewals or plan changes.
      if (previousStatus === SubscriptionStatus.ACTIVE && subscription.planId === planId) {
        // Just renewing or duplicate activation
        subscription = await tx.subscription.update({
          where: { id: subscription.id },
          data: {
            currentPeriodStart: now,
            currentPeriodEnd: currentPeriodEnd,
          },
        });
        await this.createEvent(tx, subscription.id, 'RENEWED', previousStatus, SubscriptionStatus.ACTIVE);
      } else {
        // Plan change or reactivation from PAST_DUE / CANCELLED / EXPIRED
        subscription = await tx.subscription.update({
          where: { id: subscription.id },
          data: {
            planId,
            provider,
            providerSubscriptionId,
            status: SubscriptionStatus.ACTIVE,
            currentPeriodStart: now,
            currentPeriodEnd: currentPeriodEnd,
            gracePeriodEndsAt: null,
            cancelledAt: null,
          },
        });

        const eventType = previousStatus === SubscriptionStatus.PAST_DUE ? 'RECOVERED' : 'ACTIVATED';
        await this.createEvent(tx, subscription.id, eventType, previousStatus, SubscriptionStatus.ACTIVE);
      }
    }

    return subscription;
  }

  async markPastDue(
    tx: Prisma.TransactionClient,
    subscriptionId: string
  ) {
    const subscription = await tx.subscription.findUnique({ where: { id: subscriptionId } });
    if (!subscription) return null;

    if (
      subscription.status !== SubscriptionStatus.ACTIVE &&
      subscription.status !== SubscriptionStatus.TRIALING
    ) {
      throw new ConflictException(`Cannot mark PAST_DUE from state ${subscription.status}`);
    }

    const previousStatus = subscription.status;
    const now = new Date();
    // Give 7 days grace period
    const graceEnds = new Date(now.getTime() + 7 * 24 * 60 * 60 * 1000);

    const updated = await tx.subscription.update({
      where: { id: subscriptionId },
      data: {
        status: SubscriptionStatus.PAST_DUE,
        gracePeriodEndsAt: graceEnds,
      },
    });

    await this.createEvent(tx, subscription.id, 'PAYMENT_FAILED', previousStatus, SubscriptionStatus.PAST_DUE);
    return updated;
  }

  async handleProviderActivatedOrCharged(
    tx: Prisma.TransactionClient,
    providerSubscriptionId: string,
    eventType: 'ACTIVATED' | 'RENEWED',
    providerPeriodEndUnix?: number,
  ) {
    const subscription = await tx.subscription.findUnique({
      where: { providerSubscriptionId },
    });
    if (!subscription) return null;

    // Do not let an out-of-order activation webhook resurrect an explicitly cancelled/expired subscription.
    if (
      subscription.status === SubscriptionStatus.CANCELLED ||
      subscription.status === SubscriptionStatus.EXPIRED ||
      subscription.status === SubscriptionStatus.RESTRICTED
    ) {
      return subscription;
    }

    const now = new Date();
    const nextPeriodEnd =
      typeof providerPeriodEndUnix === 'number' && Number.isFinite(providerPeriodEndUnix) && providerPeriodEndUnix > 0
        ? new Date(providerPeriodEndUnix * 1000)
        : addIstCalendarDays(now, 30);

    const previousStatus = subscription.status;
    const updated = await tx.subscription.update({
      where: { id: subscription.id },
      data: {
        status: SubscriptionStatus.ACTIVE,
        currentPeriodStart: now,
        currentPeriodEnd: nextPeriodEnd,
        gracePeriodEndsAt: null,
        cancelledAt: null,
      },
    });

    await this.createEvent(tx, subscription.id, eventType, previousStatus, SubscriptionStatus.ACTIVE);
    return updated;
  }

  async expire(
    tx: Prisma.TransactionClient,
    subscriptionId: string
  ) {
    const subscription = await tx.subscription.findUnique({ where: { id: subscriptionId } });
    if (!subscription) return null;

    if (subscription.status === SubscriptionStatus.EXPIRED) {
      return subscription;
    }

    if (subscription.status !== SubscriptionStatus.PAST_DUE) {
      throw new ConflictException(`Cannot EXPIRE from state ${subscription.status}`);
    }

    const claimed = await tx.subscription.updateMany({
      where: { id: subscriptionId, status: SubscriptionStatus.PAST_DUE },
      data: { status: SubscriptionStatus.EXPIRED },
    });

    const updated = await tx.subscription.findUnique({ where: { id: subscriptionId } });
    if (claimed.count > 0) {
      await this.createEvent(tx, subscription.id, 'EXPIRED', SubscriptionStatus.PAST_DUE, SubscriptionStatus.EXPIRED);
    }
    return updated;
  }

  async cancel(
    tx: Prisma.TransactionClient,
    subscriptionId: string
  ) {
    const subscription = await tx.subscription.findUnique({ where: { id: subscriptionId } });
    if (!subscription) return null;

    if (subscription.status === SubscriptionStatus.CANCELLED || subscription.status === SubscriptionStatus.EXPIRED) {
      // Idempotent
      return subscription;
    }

    const previousStatus = subscription.status;
    const updated = await tx.subscription.update({
      where: { id: subscriptionId },
      data: {
        status: SubscriptionStatus.CANCELLED,
        cancelledAt: new Date(),
      },
    });

    await this.createEvent(tx, subscription.id, 'CANCELLED', previousStatus, SubscriptionStatus.CANCELLED);
    return updated;
  }

  async establishTrial(
    tx: Prisma.TransactionClient,
    providerSubscriptionId: string,
    trialDays?: number,
    providerStartAtUnix?: number,
  ) {
    const trialSetup = await tx.trialSetup.findUnique({
      where: { providerSubscriptionId },
      include: { user: true, plan: true }
    });

    if (!trialSetup) {
      throw new ConflictException(`TrialSetup not found for provider subscription ${providerSubscriptionId}`);
    }

    if (trialSetup.status !== 'PENDING') {
      return null; // Idempotent or already handled
    }

    const effectiveTrialDays =
      trialDays && trialDays > 0
        ? trialDays
        : (trialSetup.plan?.trialDays && trialSetup.plan.trialDays > 0
          ? trialSetup.plan.trialDays
          : DEFAULT_FREE_TRIAL_DAYS);

    // Double check eligibility with proper null guards
    const conditions = [];
    if (trialSetup.emailNormalizedHash) conditions.push({ emailNormalizedHash: trialSetup.emailNormalizedHash });
    if (trialSetup.mobileNormalizedHash) conditions.push({ mobileNormalizedHash: trialSetup.mobileNormalizedHash });
    if (trialSetup.identityReferenceHash) conditions.push({ identityReferenceHash: trialSetup.identityReferenceHash });

    let existingClaim = null;
    if (conditions.length > 0) {
      existingClaim = await tx.trialClaim.findFirst({
        where: {
          OR: conditions,
        }
      });
    }

    if (existingClaim) {
      if (existingClaim.organizationId === trialSetup.organizationId) {
        const existingSub = await tx.subscription.findFirst({
          where: { organizationId: trialSetup.organizationId },
        });
        if (existingSub) {
          await tx.trialSetup.update({
            where: { id: trialSetup.id },
            data: { status: 'ESTABLISHED' },
          });
          return existingSub;
        }
      }
      await tx.trialSetup.update({
        where: { id: trialSetup.id },
        data: { status: 'ABANDONED' },
      });
      throw new ConflictException('Free trial has already been claimed.');
    }

    const now = new Date();
    const computedEnd = addIstCalendarDays(now, effectiveTrialDays);
    let trialEndsAt = computedEnd;
    if (
      typeof providerStartAtUnix === 'number' &&
      Number.isFinite(providerStartAtUnix) &&
      providerStartAtUnix > 0
    ) {
      const providerEnd = new Date(providerStartAtUnix * 1000);
      if (providerEnd.getTime() < computedEnd.getTime()) {
        trialEndsAt = providerEnd.getTime() >= now.getTime() ? providerEnd : now;
      }
    }

    // 1. Create the subscription in TRIALING state
    const subscription = await tx.subscription.create({
      data: {
        organizationId: trialSetup.organizationId,
        planId: trialSetup.planId,
        provider: 'RAZORPAY',
        providerSubscriptionId: providerSubscriptionId,
        status: SubscriptionStatus.TRIALING,
        currentPeriodStart: getIstMidnightUtc(now),
        currentPeriodEnd: trialEndsAt,
      },
    });

    // 2. Create the permanent TrialClaim
    await tx.trialClaim.create({
      data: {
        userId: trialSetup.userId,
        organizationId: trialSetup.organizationId,
        trialPlanId: trialSetup.planId,
        subscriptionId: subscription.id,
        emailNormalizedHash: trialSetup.emailNormalizedHash,
        mobileNormalizedHash: trialSetup.mobileNormalizedHash,
        identityReferenceHash: trialSetup.identityReferenceHash,
        status: 'ESTABLISHED',
        startedAt: now,
        endsAt: trialEndsAt,
      }
    });

    // 3. Mark setup as completed
    await tx.trialSetup.update({
      where: { id: trialSetup.id },
      data: { status: 'COMPLETED' }
    });

    await this.createEvent(tx, subscription.id, 'TRIAL_ESTABLISHED', null, SubscriptionStatus.TRIALING);

    return subscription;
  }

  /**
   * Lazily transitions an expired TRIALING / ACTIVE subscription to EXPIRED.
   */
  async expireIfEnded(tx: Prisma.TransactionClient, subscriptionId: string) {
    const subscription = await tx.subscription.findUnique({ where: { id: subscriptionId } });
    if (!subscription) return null;

    const now = new Date();
    if (
      (subscription.status === SubscriptionStatus.TRIALING ||
        subscription.status === SubscriptionStatus.ACTIVE) &&
      subscription.currentPeriodEnd &&
      subscription.currentPeriodEnd.getTime() <= now.getTime()
    ) {
      const previousStatus = subscription.status;
      const claimed = await tx.subscription.updateMany({
        where: { id: subscription.id, status: previousStatus },
        data: { status: SubscriptionStatus.EXPIRED },
      });

      const updated = await tx.subscription.findUnique({ where: { id: subscription.id } });
      if (claimed.count > 0) {
        await tx.trialClaim.updateMany({
          where: {
            OR: [
              { subscriptionId: subscription.id },
              { organizationId: subscription.organizationId, status: TrialStatus.ESTABLISHED },
            ],
          },
          data: { status: TrialStatus.EXPIRED },
        });

        await this.createEvent(
          tx,
          subscription.id,
          previousStatus === SubscriptionStatus.TRIALING ? 'TRIAL_EXPIRED' : 'SUBSCRIPTION_EXPIRED',
          previousStatus,
          SubscriptionStatus.EXPIRED,
        );
      }
      return updated;
    }

    return subscription;
  }

  /**
   * Admin operation: adds/sets days, exact end date, or transitions status
   * for an organization's trial or active subscription.
   * Creates a Subscription row (and default Plan if DB has none) when none exists yet.
   */
  async manageOrganizationSubscription(
    tx: Prisma.TransactionClient,
    params: {
      organizationId: string;
      userCreatedAt: Date;
      mode?: 'add' | 'set_days' | 'set_end_date' | 'set_status';
      days?: number;
      exactEndDate?: Date;
      targetStatus?: SubscriptionStatus;
      planId?: string;
      defaultFreeTrialDays?: number;
      actorId: string;
      reason?: string;
    },
  ) {
    const now = new Date();
    const todayStart = getIstMidnightUtc(now);
    const mode = params.mode ?? 'add';
    const existingSub = await tx.subscription.findFirst({
      where: { organizationId: params.organizationId },
      orderBy: { updatedAt: 'desc' },
      include: { plan: true },
    });

    const isRevoking =
      params.targetStatus === SubscriptionStatus.EXPIRED ||
      params.targetStatus === SubscriptionStatus.CANCELLED ||
      params.targetStatus === SubscriptionStatus.RESTRICTED;

    const nextStatus =
      params.targetStatus ??
      (existingSub?.status === SubscriptionStatus.ACTIVE
        ? SubscriptionStatus.ACTIVE
        : SubscriptionStatus.TRIALING);

    const daysValue = params.days ?? 0;
    const fallbackTrialDays =
      params.defaultFreeTrialDays && params.defaultFreeTrialDays > 0
        ? params.defaultFreeTrialDays
        : DEFAULT_FREE_TRIAL_DAYS;

    let newPeriodEnd: Date;
    if (isRevoking && mode !== 'set_end_date') {
      newPeriodEnd = now;
    } else if (mode === 'set_end_date' && params.exactEndDate) {
      newPeriodEnd = params.exactEndDate;
    } else if (mode === 'set_days') {
      newPeriodEnd = addIstCalendarDays(now, Math.max(0, daysValue));
    } else {
      // mode === 'add'
      let baseDate: Date = now;
      if (
        existingSub &&
        (existingSub.status === SubscriptionStatus.TRIALING ||
          existingSub.status === SubscriptionStatus.ACTIVE) &&
        existingSub.currentPeriodEnd &&
        existingSub.currentPeriodEnd.getTime() > now.getTime()
      ) {
        baseDate = existingSub.currentPeriodEnd;
      } else if (!existingSub) {
        const initialDefaultEnd = addIstCalendarDays(params.userCreatedAt, fallbackTrialDays);
        if (initialDefaultEnd.getTime() > now.getTime()) {
          baseDate = initialDefaultEnd;
        }
      }
      newPeriodEnd = addIstCalendarDays(baseDate, daysValue);
    }

    if (existingSub) {
      const hasValidExistingStart =
        !isRevoking &&
        mode === 'add' &&
        (existingSub.status === SubscriptionStatus.TRIALING ||
          existingSub.status === SubscriptionStatus.ACTIVE) &&
        existingSub.currentPeriodEnd &&
        existingSub.currentPeriodEnd.getTime() > now.getTime() &&
        existingSub.currentPeriodStart != null;

      const updated = await tx.subscription.update({
        where: { id: existingSub.id },
        data: {
          ...(params.planId ? { planId: params.planId } : {}),
          status: nextStatus,
          currentPeriodStart: hasValidExistingStart ? existingSub.currentPeriodStart : todayStart,
          currentPeriodEnd:
            mode === 'set_status' && !isRevoking ? existingSub.currentPeriodEnd : newPeriodEnd,
          gracePeriodEndsAt: null,
          cancelledAt: nextStatus === SubscriptionStatus.CANCELLED ? now : null,
        },
        include: { plan: true },
      });

      const claimStatus =
        nextStatus === SubscriptionStatus.ACTIVE
          ? TrialStatus.CONVERTED
          : nextStatus === SubscriptionStatus.CANCELLED
            ? TrialStatus.CANCELLED
            : nextStatus === SubscriptionStatus.EXPIRED || nextStatus === SubscriptionStatus.RESTRICTED
              ? TrialStatus.EXPIRED
              : TrialStatus.ESTABLISHED;

      await tx.trialClaim.updateMany({
        where: {
          OR: [
            { subscriptionId: updated.id },
            { organizationId: params.organizationId },
          ],
        },
        data: {
          status: claimStatus,
          endsAt: updated.currentPeriodEnd,
          ...(nextStatus === SubscriptionStatus.CANCELLED ? { cancelledAt: now } : {}),
        },
      });

      const eventType = isRevoking
        ? `ADMIN_SUBSCRIPTION_${nextStatus}`
        : nextStatus === SubscriptionStatus.ACTIVE
          ? 'ADMIN_SUBSCRIPTION_UPDATED'
          : 'ADMIN_TRIAL_UPDATED';

      await tx.subscriptionEvent.create({
        data: {
          subscriptionId: updated.id,
          eventType,
          previousStatus: existingSub.status,
          newStatus: nextStatus,
          metadata: {
            mode,
            days: params.days ?? null,
            newPeriodEnd: updated.currentPeriodEnd?.toISOString() ?? null,
            actorId: params.actorId,
            reason: params.reason ?? null,
          },
        },
      });

      return { before: existingSub, after: updated };
    }

    // No subscription record yet — find requested or fallback ACTIVE plan
    let plan = params.planId
      ? await tx.plan.findUnique({ where: { id: params.planId } })
      : null;

    if (!plan) {
      plan = await tx.plan.findFirst({
        where: { status: 'ACTIVE' },
        orderBy: { monthlyPrice: 'asc' },
      });
    }

    if (!plan) {
      plan = await tx.plan.create({
        data: {
          name: 'Professional Plan',
          slug: `pro-${Date.now()}`,
          description: 'Standard Mandap Builder subscription',
          monthlyPrice: 99,
          monthlyCompareAtPrice: 199,
          yearlyPrice: 1199,
          yearlyCompareAtPrice: 2398,
          yearlyBadgeText: 'BEST VALUE',
          trialDays: fallbackTrialDays,
          currency: 'INR',
          status: 'ACTIVE',
        },
      });
    }

    const created = await tx.subscription.create({
      data: {
        organizationId: params.organizationId,
        planId: plan.id,
        provider: 'ADMIN_GRANT',
        status: nextStatus,
        currentPeriodStart: todayStart,
        currentPeriodEnd: newPeriodEnd,
        cancelledAt: nextStatus === SubscriptionStatus.CANCELLED ? now : null,
      },
      include: { plan: true },
    });

    await tx.subscriptionEvent.create({
      data: {
        subscriptionId: created.id,
        eventType: nextStatus === SubscriptionStatus.ACTIVE ? 'ADMIN_SUBSCRIPTION_GRANTED' : 'ADMIN_TRIAL_GRANTED',
        previousStatus: null,
        newStatus: nextStatus,
        metadata: {
          mode,
          days: params.days ?? null,
          newPeriodEnd: newPeriodEnd.toISOString(),
          actorId: params.actorId,
          reason: params.reason ?? null,
        },
      },
    });

    return { before: null, after: created };
  }

  /**
   * Admin operation: adds [days] IST calendar days to an organization's trial or active subscription.
   */
  async extendOrganizationPeriod(
    tx: Prisma.TransactionClient,
    params: {
      organizationId: string;
      userCreatedAt: Date;
      days: number;
      targetStatus?: SubscriptionStatus;
      defaultFreeTrialDays?: number;
      actorId: string;
      reason?: string;
    },
  ) {
    return this.manageOrganizationSubscription(tx, {
      ...params,
      mode: 'add',
    });
  }

  private async createEvent(
    tx: Prisma.TransactionClient,
    subscriptionId: string,
    eventType: string,
    previousStatus: string | null,
    newStatus: string
  ) {
    return tx.subscriptionEvent.create({
      data: {
        subscriptionId,
        eventType,
        previousStatus,
        newStatus,
      },
    });
  }
}
