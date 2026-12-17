'use client';

import { useState } from 'react';
import { OrganizationMember, PaginatedResponse } from '@/types';
import { DataTable, DataTableColumn } from '@/components/tables/DataTable';
import { removeMember, updateMemberRole } from './actions';
import Link from 'next/link';
import { useTableQueryParams } from '@/lib/use-table-query';
import { getErrorMessage } from '@/lib/errors';
import { useConfirm } from '@/components/ui/ConfirmDialogProvider';

export default function MembershipsTable({ 
  organizationId, 
  initialData 
}: { 
  organizationId: string;
  initialData: PaginatedResponse<OrganizationMember> 
}) {
  const { handlePageChange, handleLimitChange } = useTableQueryParams();
  const { confirm, showAlert } = useConfirm();
  const [error, setError] = useState<string | null>(null);

  const handleRemove = async (userId: string) => {
    const confirmed = await confirm({
      title: 'Remove Organization Member',
      message: 'Are you sure you want to remove this member from the organization?',
      confirmLabel: 'Remove Member',
      tone: 'danger',
    });
    if (!confirmed) return;
    setError(null);
    try {
      const res = await removeMember(organizationId, userId);
      if (res.error) setError(res.error);
    } catch (e: unknown) {
      setError(getErrorMessage(e, 'Removal failed'));
    }
  };

  const handleChangeRole = async (userId: string, currentRole: string) => {
    // Only EDITOR/VIEWER changes are supported through generic endpoints
    if (currentRole === 'OWNER') {
      await showAlert({
        title: 'Role Locked',
        message: 'OWNER role cannot be modified through this interface.',
        tone: 'info',
      });
      return;
    }
    
    const newRole = currentRole === 'EDITOR' ? 'VIEWER' : 'EDITOR';
    const confirmed = await confirm({
      title: 'Change Member Role',
      message: `Are you sure you want to change this member's role to ${newRole}?`,
      confirmLabel: `Change to ${newRole}`,
      tone: 'primary',
    });
    if (!confirmed) return;

    setError(null);
    try {
      const res = await updateMemberRole(organizationId, userId, newRole);
      if (res.error) setError(res.error);
    } catch (e: unknown) {
      setError(getErrorMessage(e, 'Update failed'));
    }
  };

  const columns = [
    {
      header: 'User',
      cell: (member: OrganizationMember) => (
        <div>
          <div className="font-medium text-gray-900">
            <Link href={`/admin/users/${member.userId}`} className="hover:underline text-blue-600">
              {member.user?.firstName} {member.user?.lastName}
            </Link>
          </div>
          <div className="text-xs text-gray-500">{member.user?.email}</div>
        </div>
      ),
    },
    {
      header: 'Role',
      cell: (member: OrganizationMember) => (
        <span className={`inline-flex items-center rounded-md px-2 py-1 text-xs font-medium ${
          member.role === 'OWNER' ? 'bg-purple-50 text-purple-700 ring-1 ring-inset ring-purple-700/10' :
          member.role === 'EDITOR' ? 'bg-blue-50 text-blue-700 ring-1 ring-inset ring-blue-700/10' :
          'bg-gray-50 text-gray-600 ring-1 ring-inset ring-gray-500/10'
        }`}>
          {member.role}
        </span>
      ),
    },
    {
      header: 'Joined At',
      cell: (member: OrganizationMember) => new Date(member.createdAt).toLocaleDateString('en-GB'),
    },
    {
      header: 'Actions',
      cell: (member: OrganizationMember) => (
        <div className="flex gap-2">
          {member.role !== 'OWNER' && (
            <>
              <button 
                onClick={() => handleChangeRole(member.userId, member.role)}
                className="text-xs font-medium text-blue-600 hover:text-blue-900 bg-blue-50 px-2 py-1 rounded"
              >
                Make {member.role === 'EDITOR' ? 'VIEWER' : 'EDITOR'}
              </button>
              <button 
                onClick={() => handleRemove(member.userId)}
                className="text-xs font-medium text-red-600 hover:text-red-900 bg-red-50 px-2 py-1 rounded"
              >
                Remove
              </button>
            </>
          )}
        </div>
      ),
    }
  ];

  return (
    <div className="space-y-4">
      {error && <div className="p-3 bg-red-50 text-red-800 text-sm rounded-md">{error}</div>}
      
      <DataTable
        data={initialData.data}
        columns={columns as DataTableColumn<OrganizationMember>[]}
        pagination={initialData.meta}
        onPageChange={handlePageChange}
        onLimitChange={handleLimitChange}
        rowKey={(row) => row.id}
        emptyMessage="No members found in this organization."
      />
    </div>
  );
}
