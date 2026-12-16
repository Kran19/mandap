'use client';

import { useRouter, usePathname, useSearchParams } from 'next/navigation';
import { useState, useCallback } from 'react';
import { PaginatedResponse, AuditLog } from '@/types';
import { DataTable } from '@/components/tables/DataTable';
import Link from 'next/link';
import { Search } from 'lucide-react';

export function AuditLogsClientTable({ initialData, search }: { initialData: PaginatedResponse<AuditLog>; search: string }) {
  const router = useRouter();
  const pathname = usePathname();
  const searchParams = useSearchParams();

  const [searchInput, setSearchInput] = useState(search);

  const createQueryString = useCallback(
    (name: string, value: string) => {
      const params = new URLSearchParams(searchParams.toString());
      if (value) params.set(name, value);
      else params.delete(name);
      if (name === 'search') params.delete('page');
      return params.toString();
    },
    [searchParams],
  );

  const handleSearch = (e: React.FormEvent) => {
    e.preventDefault();
    router.push(pathname + '?' + createQueryString('search', searchInput));
  };

  const handlePageChange = (page: number) => {
    router.push(pathname + '?' + createQueryString('page', page.toString()));
  };

  const columns = [
    {
      header: 'Action',
      cell: (log: AuditLog) => (
        <div className="font-mono text-xs font-semibold text-gray-900">
          <Link href={`/admin/audit-logs/${log.id}`} className="hover:underline text-blue-600">
            {log.action}
          </Link>
        </div>
      ),
    },
    {
      header: 'Actor',
      cell: (log: AuditLog) => {
        if (log.actorUser) {
          const name = [log.actorUser.firstName, log.actorUser.lastName].filter(Boolean).join(' ') || log.actorUser.email || log.actorUser.phone;
          return <span className="text-sm text-gray-800">{name}</span>;
        }
        return <span className="text-xs font-mono text-gray-500">{log.actorUserId || log.adminId || 'System'}</span>;
      },
    },
    {
      header: 'Target Resource',
      cell: (log: AuditLog) => (
        <span className="text-sm text-gray-700">
          {log.resourceType || '-'}{' '}
          {log.resourceId ? <span className="font-mono text-xs text-gray-500">({log.resourceId})</span> : ''}
        </span>
      ),
    },
    {
      header: 'Timestamp (IST)',
      cell: (log: AuditLog) => (
        <span className="text-xs text-gray-600" suppressHydrationWarning>
          {new Date(log.createdAt).toLocaleString('en-IN', { timeZone: 'Asia/Kolkata' })}
        </span>
      ),
    },
    {
      header: 'Details',
      cell: (log: AuditLog) => (
        <Link href={`/admin/audit-logs/${log.id}`} className="text-sm text-blue-600 hover:text-blue-900">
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
        rowKey={(row) => row.id}
        emptyMessage={search ? 'No audit logs found matching your search.' : 'No audit logs found.'}
      />
    </div>
  );
}
