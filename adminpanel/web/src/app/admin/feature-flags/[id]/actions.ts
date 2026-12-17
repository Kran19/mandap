'use server';

import { fetchApi } from '@/lib/api/client';
import { getErrorMessage, getErrorStatus } from '@/lib/errors';
import { assertSafeId } from '@/lib/validation/id';
import { revalidatePath } from 'next/cache';

export interface SaveFeatureFlagPayload {
  key?: string;
  description?: string;
  enabled: boolean;
}

export async function saveFeatureFlag(id: string | null, data: SaveFeatureFlagPayload) {
  try {
    if (id) {
      const safeId = assertSafeId(id, 'feature flag ID');
      await fetchApi(`/api/v1/admin/feature-flags/${safeId}`, {
        method: 'PATCH',
        body: JSON.stringify(data),
      });
      revalidatePath(`/admin/feature-flags/${safeId}`);
    } else {
      await fetchApi(`/api/v1/admin/feature-flags`, {
        method: 'POST',
        body: JSON.stringify(data),
      });
    }
    
    revalidatePath('/admin/feature-flags');
    return { success: true };
  } catch (error: unknown) {
    if (getErrorStatus(error) === 403) {
      return { error: 'You do not have permission to modify feature flags.' };
    }
    return { error: getErrorMessage(error, 'Failed to save feature flag.') };
  }
}
