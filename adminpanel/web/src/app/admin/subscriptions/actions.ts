'use server';

import { fetchApi } from '@/lib/api/client';
import { getErrorMessage, getErrorStatus } from '@/lib/errors';
import { assertSafeId } from '@/lib/validation/id';
import { extendUserTrialSchema, parseActionInput } from '@/lib/validation/actions';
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
    const safeSubscriptionId = assertSafeId(subscriptionId, 'subscription ID');
    const validated = parseActionInput(extendUserTrialSchema, {
      mode: options?.mode ?? 'add',
      days,
      exactEndDate: options?.exactEndDate,
      status,
      reason,
    });
    await fetchApi(`/api/v1/admin/subscriptions/${safeSubscriptionId}/extend`, {
      method: 'POST',
      body: JSON.stringify({
        mode: validated.mode ?? 'add',
        days: validated.days,
        ...(validated.exactEndDate ? { exactEndDate: validated.exactEndDate } : {}),
        ...(validated.status ? { status: validated.status } : {}),
        ...(validated.reason ? { reason: validated.reason } : {}),
      }),
    });

    revalidatePath('/admin/subscriptions');
    revalidatePath('/admin/users');
    revalidatePath('/admin');
    return { success: true };
  } catch (error: unknown) {
    if (getErrorStatus(error) === 403) {
      return { error: 'You do not have permission to extend subscriptions.' };
    }
    return { error: getErrorMessage(error, 'Failed to extend subscription.') };
  }
}
