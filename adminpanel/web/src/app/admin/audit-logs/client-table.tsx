'use client';

import { useState } from 'react';
import { PaginatedResponse, AuditLog } from '@/types';
import { DataTable, DataTableColumn } from '@/components/tables/DataTable';
import Link from 'next/link';
import { Search } from 'lucide-react';
import { useTableQueryParams } from '@/lib/use-table-query';

export function AuditLogsClientTable({ initialData, search }: { initialData: PaginatedResponse<AuditLog>; search: string }) {
  const { updateParams, handlePageChange, handleLimitChange } = useTableQueryParams();
  const [searchInput, setSearchInput] = useState(search);

  const handleSearch = (e: React.FormEvent) => {
    e.preventDefault();
    updateParams({ search: searchInput });
  };

  const columns: DataTableColumn<AuditLog>[] = [
    {
      header: 'Action',
      cellClassName: 'whitespace-nowrap',
      cell: (log: AuditLog) => (
        <div className="font-mono text-xs font-semibold text-gray-900 whitespace-nowrap">
          <Link href={`/admin/audit-logs/${log.id}`} className="hover:underline text-blue-600">
            {log.action}
          </Link>
        </div>
      ),
    },
    {
      header: 'Actor',
      cellClassName: 'whitespace-nowrap',
      cell: (log: AuditLog) => {
        if (log.actorUser) {
          const name = [log.actorUser.firstName, log.actorUser.lastName].filter(Boolean).join(' ') || log.actorUser.email || log.actorUser.phone;
          return <span className="text-sm text-gray-800 whitespace-nowrap">{name}</span>;
        }
        return <span className="text-xs font-mono text-gray-500 whitespace-nowrap">{log.actorUserId || log.adminId || 'System'}</span>;
      },
    },
    {
      header: 'Target Resource',
      cellClassName: 'whitespace-nowrap',
      cell: (log: AuditLog) => (
        <span className="text-sm text-gray-700 whitespace-nowrap">
          {log.resourceType || '-'}{' '}
          {log.resourceId ? <span className="font-mono text-xs text-gray-500">({log.resourceId})</span> : ''}
        </span>
      ),
    },
    {
      header: 'Timestamp (IST)',
      cellClassName: 'whitespace-nowrap',
      cell: (log: AuditLog) => (
        <span className="text-xs text-gray-600 whitespace-nowrap" suppressHydrationWarning>
          {new Date(log.createdAt).toLocaleString('en-IN', { timeZone: 'Asia/Kolkata' })}
        </span>
      ),
    },
    {
      header: 'Details',
      cellClassName: 'whitespace-nowrap',
      cell: (log: AuditLog) => (
        <Link href={`/admin/audit-logs/${log.id}`} className="whitespace-nowrap text-sm font-medium text-blue-600 hover:text-blue-900">
          View
        </Link>
      ),
    },
  ];

  return (
    <div className="space-y-4">
      <form onSubmit={handleSearch} className="flex gap-2 max-w-sm">
        <div className="relative flex-1">
          <div className="pointer-events-none absolute inset-y-0 left-0 flex items-center pl-3">
            <Search className="h-4 w-4 text-gray-400" />
          </div>
          <input
            type="text"
            className="block w-full rounded-md border border-gray-300 pl-10 px-3 py-2 text-sm"
            placeholder="Search action or resource..."
            value={searchInput}
            onChange={(e) => setSearchInput(e.target.value)}
          />
        </div>
        <button
          type="submit"
          className="rounded-md bg-white px-3 py-2 text-sm font-semibold text-gray-900 shadow-sm ring-1 ring-inset ring-gray-300 hover:bg-gray-50"
        >
          Search
        </button>
      </form>

      <DataTable
        data={initialData?.data || []}
        columns={columns}
        pagination={initialData?.meta}
        onPageChange={handlePageChange}
        onLimitChange={handleLimitChange}
        rowKey={(row) => row.id}
        emptyMessage={search ? 'No audit logs found matching your search.' : 'No audit logs found.'}
      />
    </div>
  );
}
