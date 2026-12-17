'use server';

import { fetchApi } from '@/lib/api/client';
import { getErrorMessage } from '@/lib/errors';
import { revalidatePath } from 'next/cache';
import {
  bulkExtendTrialSchema,
  createUserSchema,
  parseActionInput,
} from '@/lib/validation/actions';
import {
  deleteUser as apiDeleteUser,
  updateUserStatus as apiUpdateUserStatus,
  extendUserTrial as apiExtendUserTrial,
} from './[id]/actions';

export async function deleteUser(userId: string) {
  return apiDeleteUser(userId);
}

export async function updateUserStatus(userId: string, status: string) {
  return apiUpdateUserStatus(userId, status);
}

export async function extendUserTrial(
  userId: string,
  days: number,
  status?: 'TRIALING' | 'ACTIVE' | 'EXPIRED' | 'CANCELLED',
  reason?: string,
) {
  return apiExtendUserTrial(userId, days, status, reason);
}

export async function createUserAction(data: {
  phone: string;
  email?: string;
  password: string;
  firstName?: string;
  lastName?: string;
  gender?: string;
  aadhaarNumber?: string;
  trialDays?: number;
  subscriptionStatus?: 'TRIALING' | 'ACTIVE';
  markVerified?: boolean;
}) {
  try {
    const validated = parseActionInput(createUserSchema, data);
    const res = await fetchApi<{ id: string }>('/api/v1/admin/users', {
      method: 'POST',
      body: JSON.stringify(validated),
    });
    revalidatePath('/admin/users');
    revalidatePath('/admin');
    return { success: true, data: res };
  } catch (error: unknown) {
    return { error: getErrorMessage(error, 'Failed to create user.') };
  }
}

export async function bulkExtendTrialAction(data: {
  userIds?: string[];
  applyToAll?: boolean;
  days: number;
  status?: 'TRIALING' | 'ACTIVE';
  reason?: string;
}) {
  try {
    const validated = parseActionInput(bulkExtendTrialSchema, data);
    const res = await fetchApi<{ success: boolean; updatedCount: number; daysAdded: number }>(
      '/api/v1/admin/users/bulk-extend-trial',
      {
        method: 'POST',
        body: JSON.stringify(validated),
      },
    );
    revalidatePath('/admin/users');
    revalidatePath('/admin/subscriptions');
    revalidatePath('/admin');
    return { success: true, data: res };
  } catch (error: unknown) {
    return { error: getErrorMessage(error, 'Failed to run bulk trial extension.') };
  }
}
