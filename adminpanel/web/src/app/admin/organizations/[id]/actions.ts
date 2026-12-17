'use server';

import { fetchApi } from '@/lib/api/client';
import { getErrorMessage, getErrorStatus } from '@/lib/errors';
import { assertSafeId } from '@/lib/validation/id';
import { parseActionInput, updateMemberRoleSchema } from '@/lib/validation/actions';
import { revalidatePath } from 'next/cache';

export async function removeMember(organizationId: string, userId: string) {
  try {
    const safeOrgId = assertSafeId(organizationId, 'organization ID');
    const safeUserId = assertSafeId(userId, 'user ID');
    await fetchApi(`/api/v1/admin/organizations/${safeOrgId}/members/${safeUserId}`, {
      method: 'DELETE',
    });
    
    revalidatePath(`/admin/organizations/${safeOrgId}`);
    return { success: true };
  } catch (error: unknown) {
    if (getErrorStatus(error) === 403) {
      return { error: 'You do not have permission to remove members.' };
    }
    return { error: getErrorMessage(error, 'Failed to remove member.') };
  }
}

export async function updateMemberRole(organizationId: string, userId: string, role: string) {
  try {
    const safeOrgId = assertSafeId(organizationId, 'organization ID');
    const safeUserId = assertSafeId(userId, 'user ID');
    const validated = parseActionInput(updateMemberRoleSchema, { role });
    await fetchApi(`/api/v1/admin/organizations/${safeOrgId}/members/${safeUserId}`, {
      method: 'PATCH',
      body: JSON.stringify(validated),
    });
    
    revalidatePath(`/admin/organizations/${safeOrgId}`);
    return { success: true };
  } catch (error: unknown) {
    if (getErrorStatus(error) === 403) {
      return { error: 'You do not have permission to update members.' };
    }
    return { error: getErrorMessage(error, 'Failed to update member role.') };
  }
}
