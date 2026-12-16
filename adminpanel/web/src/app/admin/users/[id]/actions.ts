'use server';

import { fetchApi } from '@/lib/api/client';
import { revalidatePath } from 'next/cache';

export async function updateUserStatus(userId: string, status: string) {
  try {
    await fetchApi(`/api/v1/admin/users/${userId}`, {
      method: 'PATCH',
      body: JSON.stringify({ status }),
    });

    revalidatePath('/admin/users');
    revalidatePath(`/admin/users/${userId}`);
    return { success: true };
  } catch (error: any) {
    if (error.status === 403) {
      return { error: 'You do not have permission to modify users.' };
    }
    return { error: error.message || 'Failed to update user status.' };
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
    await fetchApi(`/api/v1/admin/users/${userId}`, {
      method: 'PATCH',
      body: JSON.stringify(data),
    });

    revalidatePath('/admin/users');
    revalidatePath(`/admin/users/${userId}`);
    return { success: true };
  } catch (error: any) {
    if (error.status === 403) {
      return { error: 'You do not have permission to edit users.' };
    }
    return { error: error.message || 'Failed to update user details.' };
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
    const res = await fetchApi<{
      success: boolean;
      daysAdded: number;
      subscription: any;
    }>(`/api/v1/admin/users/${userId}/extend-trial`, {
      method: 'POST',
      body: JSON.stringify({
        mode: options?.mode ?? 'add',
        days,
        ...(options?.exactEndDate ? { exactEndDate: options.exactEndDate } : {}),
        ...(options?.planId ? { planId: options.planId } : {}),
        ...(status ? { status } : {}),
        ...(reason ? { reason } : {}),
      }),
    });

    revalidatePath('/admin/users');
    revalidatePath(`/admin/users/${userId}`);
    revalidatePath('/admin/subscriptions');
    revalidatePath('/admin');
    return { success: true, data: res };
  } catch (error: any) {
    if (error.status === 403) {
      return { error: 'You do not have permission to extend trials or subscriptions.' };
    }
    return { error: error.message || 'Failed to extend trial or subscription.' };
  }
}

export async function resetUserTrialClaim(userId: string) {
  try {
    const res = await fetchApi<{ success: boolean; deletedClaims: number; deletedSetups: number }>(
      `/api/v1/admin/users/${userId}/reset-trial-claim`,
      { method: 'POST' },
    );

    revalidatePath(`/admin/users/${userId}`);
    return { success: true, data: res };
  } catch (error: any) {
    return { error: error.message || 'Failed to reset trial claim.' };
  }
}

export async function deleteUser(userId: string) {
  try {
    await fetchApi(`/api/v1/admin/users/${userId}`, {
      method: 'DELETE',
    });

    revalidatePath('/admin/users');
    revalidatePath('/admin');
    return { success: true };
  } catch (error: any) {
    if (error.status === 403) {
      return { error: 'You do not have permission to delete users.' };
    }
    return { error: error.message || 'Failed to delete user.' };
  }
}
