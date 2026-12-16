import { SubscriptionStatus } from '@prisma/client';

export const IST_OFFSET_MS = (5 * 60 + 30) * 60 * 1000;
export const DAY_MS = 24 * 60 * 60 * 1000;
export const DEFAULT_FREE_TRIAL_DAYS = 15;

/**
 * Returns the UTC Date corresponding to 00:00:00.000 IST on the same
 * IST calendar date as [date].
 */
export function getIstMidnightUtc(date: Date = new Date()): Date {
  const istShifted = new Date(date.getTime() + IST_OFFSET_MS);
  const utcAtIstDate = Date.UTC(
    istShifted.getUTCFullYear(),
    istShifted.getUTCMonth(),
    istShifted.getUTCDate(),
    0,
    0,
    0,
    0,
  );
  return new Date(utcAtIstDate - IST_OFFSET_MS);
}

/**
 * Returns the UTC Date representing [days] IST calendar days after the IST
 * midnight of [baseDate].
 */
export function addIstCalendarDays(baseDate: Date, days: number): Date {
  return new Date(getIstMidnightUtc(baseDate).getTime() + days * DAY_MS);
}

/**
 * Computes how many IST calendar days remain until [endDate] relative to [now].
 * Returns 0 if already expired (`now >= endDate`).
 */
export function getRemainingIstDays(endDate: Date | null | undefined, now: Date = new Date()): number {
  if (!endDate || now.getTime() >= endDate.getTime()) {
    return 0;
  }
  const todayMidnight = getIstMidnightUtc(now).getTime();
  const endMidnight = getIstMidnightUtc(endDate).getTime();
  const diffDays = Math.round((endMidnight - todayMidnight) / DAY_MS);
  // If endDate is later today (e.g. non-midnight timestamp), there is still at least 1 day left
  return Math.max(1, diffDays);
}

/**
 * Computes the total span in IST calendar days between [startDate] and [endDate].
 */
export function getTotalIstDays(
  startDate: Date | null | undefined,
  endDate: Date | null | undefined,
  fallback: number = DEFAULT_FREE_TRIAL_DAYS,
): number {
  if (!startDate || !endDate) return fallback;
  const startMidnight = getIstMidnightUtc(startDate).getTime();
  const endMidnight = getIstMidnightUtc(endDate).getTime();
  const diffDays = Math.round((endMidnight - startMidnight) / DAY_MS);
  return diffDays > 0 ? diffDays : fallback;
}

export interface SubscriptionSummary {
  subscriptionId: string | null;
  organizationId: string | null;
  organizationName: string | null;
  planId: string | null;
  planName: string | null;
  subscriptionStatus: string;
  isFreeTrial: boolean;
  applicationAccess: boolean;
  remainingDays: number;
  totalTrialDays: number;
  currentPeriodStart: Date | null;
  currentPeriodEnd: Date | null;
}

/**
 * Derives a unified subscription/trial summary for admin views & entitlement checks.
 * When an organization has no Subscription record yet, users receive a complimentary
 * trial (defaulting to [defaultFreeTrialDays] or 15 days) anchored to the owner user's
 * registration date in IST.
 */
export function resolveSubscriptionSummary(params: {
  userCreatedAt: Date;
  organizationId: string | null;
  organizationName: string | null;
  defaultFreeTrialDays?: number;
  subscription?: {
    id: string;
    planId: string;
    status: SubscriptionStatus;
    currentPeriodStart: Date | null;
    currentPeriodEnd: Date | null;
    gracePeriodEndsAt?: Date | null;
    plan?: { name: string } | null;
  } | null;
  now?: Date;
}): SubscriptionSummary {
  const now = params.now ?? new Date();
  const sub = params.subscription;
  const fallbackTrialDays =
    params.defaultFreeTrialDays && params.defaultFreeTrialDays > 0
      ? params.defaultFreeTrialDays
      : DEFAULT_FREE_TRIAL_DAYS;

  if (!sub) {
    const start = getIstMidnightUtc(params.userCreatedAt);
    const end = addIstCalendarDays(params.userCreatedAt, fallbackTrialDays);
    const remainingDays = getRemainingIstDays(end, now);
    const hasAccess = remainingDays > 0;
    return {
      subscriptionId: null,
      organizationId: params.organizationId,
      organizationName: params.organizationName,
      planId: null,
      planName: `${fallbackTrialDays}-Day Free Trial`,
      subscriptionStatus: hasAccess ? SubscriptionStatus.TRIALING : SubscriptionStatus.EXPIRED,
      isFreeTrial: hasAccess,
      applicationAccess: hasAccess,
      remainingDays,
      totalTrialDays: fallbackTrialDays,
      currentPeriodStart: start,
      currentPeriodEnd: end,
    };
  }

  const periodEnd = sub.currentPeriodEnd;
  const isPeriodExpired = periodEnd != null && now.getTime() >= periodEnd.getTime();

  if (sub.status === SubscriptionStatus.TRIALING) {
    const remainingDays = getRemainingIstDays(periodEnd, now);
    const hasAccess = periodEnd == null || remainingDays > 0;
    return {
      subscriptionId: sub.id,
      organizationId: params.organizationId,
      organizationName: params.organizationName,
      planId: sub.planId,
      planName: sub.plan?.name ?? 'Free Trial',
      subscriptionStatus: hasAccess ? SubscriptionStatus.TRIALING : SubscriptionStatus.EXPIRED,
      isFreeTrial: hasAccess,
      applicationAccess: hasAccess,
      remainingDays,
      totalTrialDays: getTotalIstDays(sub.currentPeriodStart, periodEnd, Math.max(fallbackTrialDays, remainingDays)),
      currentPeriodStart: sub.currentPeriodStart,
      currentPeriodEnd: periodEnd,
    };
  }

  if (sub.status === SubscriptionStatus.ACTIVE) {
    const hasAccess = !isPeriodExpired;
    const remainingDays = periodEnd ? getRemainingIstDays(periodEnd, now) : 0;
    return {
      subscriptionId: sub.id,
      organizationId: params.organizationId,
      organizationName: params.organizationName,
      planId: sub.planId,
      planName: sub.plan?.name ?? 'Active Plan',
      subscriptionStatus: hasAccess ? SubscriptionStatus.ACTIVE : SubscriptionStatus.EXPIRED,
      isFreeTrial: false,
      applicationAccess: hasAccess,
      remainingDays,
      totalTrialDays: 0,
      currentPeriodStart: sub.currentPeriodStart,
      currentPeriodEnd: periodEnd,
    };
  }

  if (sub.status === SubscriptionStatus.PAST_DUE) {
    const inGrace = sub.gracePeriodEndsAt != null && now.getTime() < sub.gracePeriodEndsAt.getTime();
    return {
      subscriptionId: sub.id,
      organizationId: params.organizationId,
      organizationName: params.organizationName,
      planId: sub.planId,
      planName: sub.plan?.name ?? null,
      subscriptionStatus: inGrace ? SubscriptionStatus.PAST_DUE : SubscriptionStatus.EXPIRED,
      isFreeTrial: false,
      applicationAccess: false,
      remainingDays: 0,
      totalTrialDays: 0,
      currentPeriodStart: sub.currentPeriodStart,
      currentPeriodEnd: periodEnd,
    };
  }

  return {
    subscriptionId: sub.id,
    organizationId: params.organizationId,
    organizationName: params.organizationName,
    planId: sub.planId,
    planName: sub.plan?.name ?? null,
    subscriptionStatus: sub.status,
    isFreeTrial: false,
    applicationAccess: false,
    remainingDays: 0,
    totalTrialDays: getTotalIstDays(sub.currentPeriodStart, periodEnd),
    currentPeriodStart: sub.currentPeriodStart,
    currentPeriodEnd: periodEnd,
  };
}
