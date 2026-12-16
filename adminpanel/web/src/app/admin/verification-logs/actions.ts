'use server';

import { fetchApi } from '@/lib/api/client';
import { revalidatePath } from 'next/cache';

export async function updateSmsOtpCostAction(smsOtpCostInr: number) {
  try {
    const updated = await fetchApi<{ smsOtpCostInr?: number }>('/api/v1/admin/settings', {
      method: 'PATCH',
      body: JSON.stringify({ smsOtpCostInr }),
    });

    revalidatePath('/admin/verification-logs');
    revalidatePath('/admin/settings');
    return {
      success: true,
      smsOtpCostInr: updated?.smsOtpCostInr ?? smsOtpCostInr,
    };
  } catch (error: unknown) {
    const message = error instanceof Error ? error.message : 'Failed to update SMS OTP cost.';
    return {
      error: message || 'Failed to update SMS OTP cost.',
    };
  }
}
