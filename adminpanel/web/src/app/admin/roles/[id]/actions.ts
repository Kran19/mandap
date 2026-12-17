'use server';

import { fetchApi } from '@/lib/api/client';
import { getErrorMessage, getErrorStatus } from '@/lib/errors';
import { assertSafeId } from '@/lib/validation/id';
import { parseActionInput, saveRoleSchema } from '@/lib/validation/actions';
import { revalidatePath } from 'next/cache';

export interface SaveRolePayload {
  name: string;
  description?: string;
  isActive: boolean;
  permissions: string[];
}

export async function saveRole(id: string | null, data: SaveRolePayload) {
  try {
    const validated = parseActionInput(saveRoleSchema, data);
    if (id) {
      const safeId = assertSafeId(id, 'role ID');
      await fetchApi(`/api/v1/admin/roles/${safeId}`, {
        method: 'PATCH',
        body: JSON.stringify(validated),
      });
      revalidatePath(`/admin/roles/${safeId}`);
    } else {
      await fetchApi(`/api/v1/admin/roles`, {
        method: 'POST',
        body: JSON.stringify(validated),
      });
    }
    
    revalidatePath('/admin/roles');
    return { success: true };
  } catch (error: unknown) {
    if (getErrorStatus(error) === 403) {
      return { error: 'You do not have permission to modify roles.' };
    }
    return { error: getErrorMessage(error, 'Failed to save role.') };
  }
}
