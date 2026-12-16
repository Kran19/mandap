import { describe, expect, it, vi } from 'vitest';
import { EntitlementService } from './entitlement.service.js';
import { SubscriptionStatus } from '@prisma/client';

describe('EntitlementService', () => {
  it('grants complimentary 15-day trial from owner creation date when no subscription exists', async () => {
    const ownerCreatedAt = new Date(Date.now() - 2 * 24 * 60 * 60 * 1000);
    const prisma: any = {
      subscription: { findFirst: vi.fn().mockResolvedValue(null) },
      organizationMember: {
        findFirst: vi.fn().mockResolvedValue({
          role: 'OWNER',
          user: { createdAt: ownerCreatedAt },
          organization: { name: 'Mandap Org' },
        }),
      },
    };
    const subscriptionsService: any = {};
    const service = new EntitlementService(prisma, subscriptionsService);

    const res = await service.getApplicationAccess('org-1');
    expect(res.applicationAccess).toBe(true);
    expect(res.subscriptionStatus).toBe(SubscriptionStatus.TRIALING);
    expect(res.isFreeTrial).toBe(true);
    expect(res.remainingTrialDays).toBeGreaterThanOrEqual(12);
    expect(res.remainingTrialDays).toBeLessThanOrEqual(14);
  });

  it('denies access when no subscription exists and initial 15 days elapsed', async () => {
    const ownerCreatedAt = new Date(Date.now() - 20 * 24 * 60 * 60 * 1000);
    const prisma: any = {
      subscription: { findFirst: vi.fn().mockResolvedValue(null) },
      organizationMember: {
        findFirst: vi.fn().mockResolvedValue({
          role: 'OWNER',
          user: { createdAt: ownerCreatedAt },
          organization: { name: 'Expired Org' },
        }),
      },
    };
    const service = new EntitlementService(prisma, {} as any);

    const res = await service.getApplicationAccess('org-2');
    expect(res.applicationAccess).toBe(false);
    expect(res.subscriptionStatus).toBe(SubscriptionStatus.EXPIRED);
    expect(res.remainingTrialDays).toBe(0);
  });

  it('grants extended TRIALING subscription access when currentPeriodEnd is in the future', async () => {
    const futureEnd = new Date(Date.now() + 14 * 24 * 60 * 60 * 1000);
    const prisma: any = {
      subscription: {
        findFirst: vi.fn().mockResolvedValue({
          id: 'sub-1',
          organizationId: 'org-3',
          planId: 'plan-1',
          status: SubscriptionStatus.TRIALING,
          currentPeriodStart: new Date(),
          currentPeriodEnd: futureEnd,
          plan: { id: 'plan-1', name: 'Trial', features: [], limits: [] },
          organization: { name: 'Extended Org' },
        }),
      },
    };
    const service = new EntitlementService(prisma, {} as any);

    const res = await service.getApplicationAccess('org-3');
    expect(res.applicationAccess).toBe(true);
    expect(res.subscriptionStatus).toBe(SubscriptionStatus.TRIALING);
    expect(res.isFreeTrial).toBe(true);
    expect(res.remainingTrialDays).toBeGreaterThanOrEqual(14);
  });
});
