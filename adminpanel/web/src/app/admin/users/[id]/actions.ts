'use server';

import { fetchApi } from '@/lib/api/client';
import { getErrorMessage, getErrorStatus } from '@/lib/errors';
import { assertSafeId } from '@/lib/validation/id';
import {
  extendUserTrialSchema,
  parseActionInput,
  updateUserDetailsSchema,
  updateUserStatusSchema,
} from '@/lib/validation/actions';
import { UserSubscriptionSummary } from '@/types';
import { revalidatePath } from 'next/cache';

export async function updateUserStatus(userId: string, status: string) {
  try {
    const safeUserId = assertSafeId(userId, 'user ID');
    const validated = parseActionInput(updateUserStatusSchema, { status });
    await fetchApi(`/api/v1/admin/users/${safeUserId}`, {
      method: 'PATCH',
      body: JSON.stringify(validated),
    });

    revalidatePath('/admin/users');
    revalidatePath(`/admin/users/${safeUserId}`);
    return { success: true };
  } catch (error: unknown) {
    if (getErrorStatus(error) === 403) {
      return { error: 'You do not have permission to modify users.' };
    }
    return { error: getErrorMessage(error, 'Failed to update user status.') };
  }
}

export async function updateUserDetails(
  userId: string,
  data: {
    firstName?: string;
    lastName?: string;
    email?: string;
    phone?: string;
    gender?: string;
    aadhaarNumber?: string;
    newPassword?: string;
    mobileVerified?: boolean;
    emailVerified?: boolean;
    identityVerified?: boolean;
    status?: string;
  },
) {
  try {
    const safeUserId = assertSafeId(userId, 'user ID');
    const validated = parseActionInput(updateUserDetailsSchema, data);
    await fetchApi(`/api/v1/admin/users/${safeUserId}`, {
      method: 'PATCH',
      body: JSON.stringify(validated),
    });

    revalidatePath('/admin/users');
    revalidatePath(`/admin/users/${safeUserId}`);
    return { success: true };
  } catch (error: unknown) {
    if (getErrorStatus(error) === 403) {
      return { error: 'You do not have permission to edit users.' };
    }
    return { error: getErrorMessage(error, 'Failed to update user details.') };
  }
}

export async function extendUserTrial(
  userId: string,
  days: number,
  status?: 'TRIALING' | 'ACTIVE' | 'EXPIRED' | 'CANCELLED',
  reason?: string,
  options?: {
    mode?: 'add' | 'set_days' | 'set_end_date' | 'set_status';
    exactEndDate?: string;
    planId?: string;
  },
) {
  try {
    const safeUserId = assertSafeId(userId, 'user ID');
    const validated = parseActionInput(extendUserTrialSchema, {
      mode: options?.mode ?? 'add',
      days,
      exactEndDate: options?.exactEndDate,
      planId: options?.planId,
      status,
      reason,
    });
    const res = await fetchApi<{
      success: boolean;
      daysAdded: number;
      subscription: UserSubscriptionSummary;
    }>(`/api/v1/admin/users/${safeUserId}/extend-trial`, {
      method: 'POST',
      body: JSON.stringify({
        mode: validated.mode ?? 'add',
        days: validated.days,
        ...(validated.exactEndDate ? { exactEndDate: validated.exactEndDate } : {}),
        ...(validated.planId ? { planId: validated.planId } : {}),
        ...(validated.status ? { status: validated.status } : {}),
        ...(validated.reason ? { reason: validated.reason } : {}),
      }),
    });

    revalidatePath('/admin/users');
    revalidatePath(`/admin/users/${safeUserId}`);
    revalidatePath('/admin/subscriptions');
    revalidatePath('/admin');
    return { success: true, data: res };
  } catch (error: unknown) {
    if (getErrorStatus(error) === 403) {
      return { error: 'You do not have permission to extend trials or subscriptions.' };
    }
    return { error: getErrorMessage(error, 'Failed to extend trial or subscription.') };
  }
}

export async function resetUserTrialClaim(userId: string) {
  try {
    const safeUserId = assertSafeId(userId, 'user ID');
    const res = await fetchApi<{ success: boolean; deletedClaims: number; deletedSetups: number }>(
      `/api/v1/admin/users/${safeUserId}/reset-trial-claim`,
      { method: 'POST' },
    );

    revalidatePath(`/admin/users/${safeUserId}`);
    return { success: true, data: res };
  } catch (error: unknown) {
    return { error: getErrorMessage(error, 'Failed to reset trial claim.') };
  }
}

export async function deleteUser(userId: string) {
  try {
    const safeUserId = assertSafeId(userId, 'user ID');
    await fetchApi(`/api/v1/admin/users/${safeUserId}`, {
      method: 'DELETE',
    });

    revalidatePath('/admin/users');
    revalidatePath('/admin');
    return { success: true };
  } catch (error: unknown) {
    if (getErrorStatus(error) === 403) {
      return { error: 'You do not have permission to delete users.' };
    }
    return { error: getErrorMessage(error, 'Failed to delete user.') };
  }
}
