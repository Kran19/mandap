'use server';

import { fetchApi } from '@/lib/api/client';
import { getErrorMessage } from '@/lib/errors';
import {
  changeAdminPasswordSchema,
  parseActionInput,
  updateAdminProfileSchema,
  updateGlobalAppSettingsSchema,
} from '@/lib/validation/actions';
import { revalidatePath } from 'next/cache';

export interface UpdateProfileInput {
  email?: string;
  phone?: string;
  firstName?: string;
  lastName?: string;
}

export interface ChangePasswordInput {
  currentPassword: string;
  newPassword: string;
}

export interface UpdateAppSettingsInput {
  defaultFreeTrialDays?: number;
  supportEmail?: string;
  trialBannerEnabled?: boolean;
  trialBannerTitle?: string;
  smsOtpCostInr?: number;
}

export async function updateAdminProfile(data: UpdateProfileInput) {
  try {
    const validated = parseActionInput(updateAdminProfileSchema, data);
    const updated = await fetchApi('/api/v1/admin/me/profile', {
      method: 'PATCH',
      body: JSON.stringify(validated),
    });

    revalidatePath('/admin');
    revalidatePath('/admin/settings');
    return { success: true, user: updated };
  } catch (error: unknown) {
    return {
      error: getErrorMessage(error, 'Failed to update profile.'),
    };
  }
}

export async function changeAdminPassword(data: ChangePasswordInput) {
  try {
    const validated = parseActionInput(changeAdminPasswordSchema, data);
    const res = await fetchApi<{ message?: string }>('/api/v1/admin/me/change-password', {
      method: 'POST',
      body: JSON.stringify(validated),
    });

    revalidatePath('/admin/settings');
    return { success: true, message: res?.message || 'Password updated successfully.' };
  } catch (error: unknown) {
    return {
      error: getErrorMessage(error, 'Failed to change password.'),
    };
  }
}

export async function updateGlobalAppSettings(data: UpdateAppSettingsInput) {
  try {
    const validated = parseActionInput(updateGlobalAppSettingsSchema, data);
    const updated = await fetchApi('/api/v1/admin/settings', {
      method: 'PATCH',
      body: JSON.stringify(validated),
    });

    revalidatePath('/admin');
    revalidatePath('/admin/settings');
    revalidatePath('/admin/users');
    revalidatePath('/admin/subscriptions');
    revalidatePath('/admin/verification-logs');
    return { success: true, settings: updated };
  } catch (error: unknown) {
    return {
      error: getErrorMessage(error, 'Failed to update global settings.'),
    };
  }
}
