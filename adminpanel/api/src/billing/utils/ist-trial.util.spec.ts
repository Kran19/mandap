import { describe, expect, it } from 'vitest';
import {
  addIstCalendarDays,
  getIstMidnightUtc,
  getRemainingIstDays,
  resolveSubscriptionSummary,
} from './ist-trial.util.js';
import { SubscriptionStatus } from '@prisma/client';

describe('ist-trial.util', () => {
  it('computes exact 15-day complimentary trial anchored to IST midnight', () => {
    // Registered Dec 1, 2026 at 14:30 IST (09:00 UTC)
    const createdAt = new Date('2026-12-01T09:00:00.000Z');

    // Day 1 (Dec 1, 2026 23:00 IST = 17:30 UTC) -> 15 days remaining
    const day1 = resolveSubscriptionSummary({
      userCreatedAt: createdAt,
      organizationId: 'org-1',
      organizationName: 'Test Org',
      subscription: null,
      now: new Date('2026-12-01T17:30:00.000Z'),
    });
    expect(day1.applicationAccess).toBe(true);
    expect(day1.subscriptionStatus).toBe(SubscriptionStatus.TRIALING);
    expect(day1.remainingDays).toBe(15);

    // Day 15 (Dec 15, 2026 23:59 IST = 18:29 UTC) -> 1 day remaining
    const day15 = resolveSubscriptionSummary({
      userCreatedAt: createdAt,
      organizationId: 'org-1',
      organizationName: 'Test Org',
      subscription: null,
      now: new Date('2026-12-15T18:29:00.000Z'),
    });
    expect(day15.applicationAccess).toBe(true);
    expect(day15.remainingDays).toBe(1);

    // Day 16 (Dec 16, 2026 00:01 IST = Dec 15 18:31 UTC) -> expired (0 days)
    const day16 = resolveSubscriptionSummary({
      userCreatedAt: createdAt,
      organizationId: 'org-1',
      organizationName: 'Test Org',
      subscription: null,
      now: new Date('2026-12-15T18:31:00.000Z'),
    });
    expect(day16.applicationAccess).toBe(false);
    expect(day16.subscriptionStatus).toBe(SubscriptionStatus.EXPIRED);
    expect(day16.remainingDays).toBe(0);
  });

  it('adds 14 full IST calendar days when extending an expired user today', () => {
    const now = new Date('2026-12-16T08:00:00.000Z'); // Dec 16, 2026 13:30 IST
    const newEnd = addIstCalendarDays(now, 14);
    expect(getRemainingIstDays(newEnd, now)).toBe(14);

    // Next day Dec 17 00:05 IST -> 13 days left
    const nextDay = new Date(getIstMidnightUtc(now).getTime() + 24 * 60 * 60 * 1000 + 5 * 60 * 1000);
    expect(getRemainingIstDays(newEnd, nextDay)).toBe(13);

    // Dec 30 00:00 IST -> expired
    expect(getRemainingIstDays(newEnd, newEnd)).toBe(0);
  });
});
