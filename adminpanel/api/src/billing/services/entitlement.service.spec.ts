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

  it('returns limit 0 when subscription and complimentary trial are both expired', async () => {
    const ownerCreatedAt = new Date(Date.now() - 30 * 24 * 60 * 60 * 1000);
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

    const limit = await service.getLimit('org-expired', 'max_projects');
    expect(limit).toBe(0);
  });

  it('denies complimentary trial when org was created more than 15 days ago even after ownership transfer to a new user', async () => {
    const newOwnerCreatedAt = new Date();
    const oldOrgCreatedAt = new Date(Date.now() - 25 * 24 * 60 * 60 * 1000);
    const prisma: any = {
      subscription: { findFirst: vi.fn().mockResolvedValue(null) },
      trialClaim: { findFirst: vi.fn().mockResolvedValue(null) },
      organizationMember: {
        findFirst: vi.fn().mockResolvedValue({
          userId: 'new-user',
          role: 'OWNER',
          user: { id: 'new-user', createdAt: newOwnerCreatedAt },
          organization: { name: 'Transferred Org', createdAt: oldOrgCreatedAt },
        }),
      },
    };
    const service = new EntitlementService(prisma, {} as any);

    const res = await service.getApplicationAccess('org-transferred');
    expect(res.applicationAccess).toBe(false);
    expect(res.subscriptionStatus).toBe(SubscriptionStatus.EXPIRED);
  });

  it('denies complimentary trial on new org if owner already has a prior TrialClaim', async () => {
    const freshUserCreatedAt = new Date();
    const prisma: any = {
      subscription: { findFirst: vi.fn().mockResolvedValue(null) },
      trialClaim: { findFirst: vi.fn().mockResolvedValue({ id: 'claim-1' }) },
      organizationMember: {
        findFirst: vi.fn().mockResolvedValue({
          userId: 'repeat-user',
          role: 'OWNER',
          user: { id: 'repeat-user', createdAt: freshUserCreatedAt },
          organization: { name: 'Second Org', createdAt: freshUserCreatedAt },
        }),
      },
    };
    const service = new EntitlementService(prisma, {} as any);

    const res = await service.getApplicationAccess('org-second');
    expect(res.applicationAccess).toBe(false);
    expect(res.subscriptionStatus).toBe(SubscriptionStatus.EXPIRED);
  });
});
