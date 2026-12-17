import { z } from 'zod';

const SAFE_ID_REGEX = /^[a-zA-Z0-9_-]{1,64}$/;
const safeIdString = z.string().regex(SAFE_ID_REGEX, 'Invalid identifier format.');

export function parseActionInput<T>(schema: z.ZodType<T>, input: unknown): T {
  const result = schema.safeParse(input);
  if (!result.success) {
    const firstIssue = result.error.issues[0]?.message;
    throw new Error(firstIssue || 'Invalid request payload.');
  }
  return result.data;
}

export const createUserSchema = z.object({
  phone: z.string().trim().min(5, 'Phone number is required.').max(32),
  email: z.string().trim().max(254).optional(),
  password: z.string().min(8, 'Password must be at least 8 characters.').max(128),
  firstName: z.string().trim().max(100).optional(),
  lastName: z.string().trim().max(100).optional(),
  gender: z.string().trim().max(32).optional(),
  aadhaarNumber: z.string().trim().max(32).optional(),
  trialDays: z.number().finite().int().min(0).max(3650).optional(),
  subscriptionStatus: z.enum(['TRIALING', 'ACTIVE']).optional(),
  markVerified: z.boolean().optional(),
});

export const bulkExtendTrialSchema = z.object({
  userIds: z.array(safeIdString).max(500).optional(),
  applyToAll: z.boolean().optional(),
  days: z.number().finite().int().min(-3650).max(3650),
  status: z.enum(['TRIALING', 'ACTIVE']).optional(),
  reason: z.string().trim().max(500).optional(),
});

export const updateUserStatusSchema = z.object({
  status: z.enum(['ACTIVE', 'SUSPENDED', 'ARCHIVED', 'DELETED']),
});

export const updateUserDetailsSchema = z.object({
  firstName: z.string().trim().max(100).optional(),
  lastName: z.string().trim().max(100).optional(),
  email: z.string().trim().max(254).optional(),
  phone: z.string().trim().max(32).optional(),
  gender: z.string().trim().max(32).optional(),
  aadhaarNumber: z.string().trim().max(32).optional(),
  newPassword: z
    .string()
    .max(128)
    .refine(
      (v) => v === '' || v.length >= 8,
      'New password must be at least 8 characters.',
    )
    .optional(),
  mobileVerified: z.boolean().optional(),
  emailVerified: z.boolean().optional(),
  identityVerified: z.boolean().optional(),
  status: z.enum(['ACTIVE', 'SUSPENDED', 'ARCHIVED', 'DELETED']).optional(),
});

export const extendUserTrialSchema = z.object({
  mode: z.enum(['add', 'set_days', 'set_end_date', 'set_status']).optional(),
  days: z.number().finite().int().min(-3650).max(3650),
  exactEndDate: z
    .string()
    .trim()
    .max(64)
    .refine(
      (v) => v === '' || /^\d{4}-\d{2}-\d{2}(T[\d:.+-]+Z?)?$/.test(v),
      'Invalid end date format.',
    )
    .optional(),
  planId: safeIdString.optional(),
  status: z.enum(['TRIALING', 'ACTIVE', 'EXPIRED', 'CANCELLED']).optional(),
  reason: z.string().trim().max(500).optional(),
});

export const savePlanSchema = z.object({
  name: z.string().trim().min(1, 'Plan name is required.').max(120),
  slug: z.string().trim().max(120).optional(),
  description: z.string().trim().max(2000).optional(),
  monthlyPrice: z.number().finite().min(0),
  yearlyPrice: z.number().finite().min(0),
  monthlyCompareAtPrice: z.number().finite().min(0).nullable().optional(),
  yearlyCompareAtPrice: z.number().finite().min(0).nullable().optional(),
  yearlyBadgeText: z.string().trim().max(64).optional(),
  trialDays: z.number().finite().int().min(0).max(3650).nullable().optional(),
  monthlyProviderPlanId: z.string().trim().max(128).optional(),
  yearlyProviderPlanId: z.string().trim().max(128).optional(),
  currency: z.string().trim().min(3).max(8),
  status: z.enum(['ACTIVE', 'INACTIVE', 'ARCHIVED']),
  features: z
    .array(
      z.object({
        featureKey: z.string().trim().min(1).max(128),
        enabled: z.boolean(),
      }),
    )
    .max(100)
    .optional(),
  limits: z
    .array(
      z.object({
        key: z.string().trim().min(1).max(128),
        limit: z.number().finite().int(),
      }),
    )
    .max(100)
    .optional(),
});

export const saveRoleSchema = z.object({
  name: z.string().trim().min(1, 'Role name is required.').max(64),
  description: z.string().trim().max(500).optional(),
  isActive: z.boolean(),
  permissions: z.array(z.string().trim().min(1).max(128)).max(100),
});

export const saveFeatureFlagSchema = z.object({
  key: z.string().trim().min(1).max(128).optional(),
  description: z.string().trim().max(500).optional(),
  enabled: z.boolean(),
});

export const updateAdminProfileSchema = z.object({
  email: z.string().trim().max(254).optional(),
  phone: z.string().trim().max(32).optional(),
  firstName: z.string().trim().max(100).optional(),
  lastName: z.string().trim().max(100).optional(),
});

export const changeAdminPasswordSchema = z.object({
  currentPassword: z.string().min(1, 'Current password is required.').max(128),
  newPassword: z.string().min(8, 'New password must be at least 8 characters.').max(128),
});

export const updateGlobalAppSettingsSchema = z.object({
  defaultFreeTrialDays: z.number().finite().int().min(1).max(3650).optional(),
  supportEmail: z.string().trim().email('Invalid support email.').max(254).optional(),
  trialBannerEnabled: z.boolean().optional(),
  trialBannerTitle: z.string().trim().max(160).optional(),
  smsOtpCostInr: z.number().finite().min(0).max(1000).optional(),
});

export const createRefundSchema = z.object({
  amount: z.number().finite().positive('Refund amount must be greater than zero.'),
  reason: z.string().trim().max(500).optional(),
});

export const updateMemberRoleSchema = z.object({
  role: z.enum(['EDITOR', 'VIEWER']),
});
