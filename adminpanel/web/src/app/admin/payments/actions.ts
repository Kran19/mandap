'use server';

import { fetchApi } from '@/lib/api/client';
import { getErrorMessage } from '@/lib/errors';
import { assertSafeId } from '@/lib/validation/id';
import { createRefundSchema, parseActionInput } from '@/lib/validation/actions';
import { revalidatePath } from 'next/cache';

export async function createRefundAction(paymentId: string, amount: number, reason?: string) {
  try {
    const safePaymentId = assertSafeId(paymentId, 'payment ID');
    const validated = parseActionInput(createRefundSchema, { amount, reason });
    await fetchApi(`/api/v1/admin/payments/${safePaymentId}/refund`, {
      method: 'POST',
      body: JSON.stringify(validated),
    });
    
    revalidatePath('/admin/payments');
    revalidatePath('/admin/refunds');
    
    return { success: true };
  } catch (error: unknown) {
    return { success: false, error: getErrorMessage(error, 'Failed to create refund') };
  }
}
