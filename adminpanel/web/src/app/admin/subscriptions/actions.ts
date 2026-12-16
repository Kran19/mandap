'use server';

import { fetchApi } from '@/lib/api/client';
import { revalidatePath } from 'next/cache';

export async function extendSubscriptionAction(
  subscriptionId: string,
  days: number,
  status?: 'TRIALING' | 'ACTIVE' | 'EXPIRED' | 'CANCELLED',
  reason?: string,
  options?: {
    mode?: 'add' | 'set_days' | 'set_end_date' | 'set_status';
    exactEndDate?: string;
  },
) {
  try {
    await fetchApi(`/api/v1/admin/subscriptions/${subscriptionId}/extend`, {
      method: 'POST',
      body: JSON.stringify({
        mode: options?.mode ?? 'add',
        days,
        ...(options?.exactEndDate ? { exactEndDate: options.exactEndDate } : {}),
        ...(status ? { status } : {}),
        ...(reason ? { reason } : {}),
      }),
    });

    revalidatePath('/admin/subscriptions');
    revalidatePath('/admin/users');
    revalidatePath('/admin');
    return { success: true };
  } catch (error: any) {
    if (error.status === 403) {
      return { error: 'You do not have permission to extend subscriptions.' };
    }
    return { error: error.message || 'Failed to extend subscription.' };
  }
}
