'use server';

import { fetchApi } from '@/lib/api/client';
import { getErrorMessage, getErrorStatus } from '@/lib/errors';
import { assertSafeId } from '@/lib/validation/id';
import { parseActionInput, savePlanSchema } from '@/lib/validation/actions';
import { revalidatePath } from 'next/cache';

export interface SavePlanPayload {
  name: string;
  slug?: string;
  description?: string;
  monthlyPrice: number;
  yearlyPrice: number;
  monthlyCompareAtPrice?: number | null;
  yearlyCompareAtPrice?: number | null;
  yearlyBadgeText?: string;
  trialDays?: number | null;
  monthlyProviderPlanId?: string;
  yearlyProviderPlanId?: string;
  currency: string;
  status: string;
  features?: Array<{ featureKey: string; enabled: boolean }>;
  limits?: Array<{ key: string; limit: number }>;
}

export async function savePlan(id: string | null, data: SavePlanPayload) {
  try {
    const validated = parseActionInput(savePlanSchema, data);
    if (id) {
      const safeId = assertSafeId(id, 'plan ID');
      await fetchApi(`/api/v1/admin/plans/${safeId}`, {
        method: 'PATCH',
        body: JSON.stringify(validated),
      });
      revalidatePath(`/admin/plans/${safeId}`);
    } else {
      await fetchApi(`/api/v1/admin/plans`, {
        method: 'POST',
        body: JSON.stringify(validated),
      });
    }

    revalidatePath('/admin/plans');
    revalidatePath('/admin');
    return { success: true };
  } catch (error: unknown) {
    if (getErrorStatus(error) === 403) {
      return { error: 'You do not have permission to modify plans.' };
    }
    return { error: getErrorMessage(error, 'Failed to save plan.') };
  }
}

export async function deletePlanAction(id: string) {
  try {
    const safeId = assertSafeId(id, 'plan ID');
    const res = await fetchApi(`/api/v1/admin/plans/${safeId}`, {
      method: 'DELETE',
    });
    revalidatePath('/admin/plans');
    revalidatePath('/admin');
    return { success: true, data: res };
  } catch (error: unknown) {
    return { error: getErrorMessage(error, 'Failed to delete plan.') };
  }
}
