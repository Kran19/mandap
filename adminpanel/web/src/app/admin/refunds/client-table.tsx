'use client';

import { useState } from 'react';
import { PaginatedResponse, AdminRefundRow } from '@/types';
import { DataTable, DataTableColumn } from '@/components/tables/DataTable';
import { StatusBadge } from '@/components/ui/StatusBadge';
import Link from 'next/link';
import { Search } from 'lucide-react';
import { useTableQueryParams } from '@/lib/use-table-query';

export function RefundsClientTable({
  initialData,
  search,
}: {
  initialData: PaginatedResponse<AdminRefundRow>;
  search: string;
}) {
  const { updateParams, handlePageChange, handleLimitChange } = useTableQueryParams();
  const [searchInput, setSearchInput] = useState(search);

  const columns: DataTableColumn<AdminRefundRow>[] = [
    {
      header: 'Refund ID',
      cellClassName: 'whitespace-nowrap',
      cell: (r: AdminRefundRow) => (
        <span className="font-mono text-xs font-semibold text-gray-900 whitespace-nowrap">{r.providerRefundId || r.id}</span>
      ),
    },
    {
      header: 'Customer / Organization',
      cellClassName: 'whitespace-nowrap',
      cell: (r: AdminRefundRow) => {
        const u = r.payment?.order?.user;
        return u ? (
          <div className="whitespace-nowrap">
            <Link href={`/admin/users/${u.id}`} className="text-sm font-medium text-blue-600 hover:underline">
              {[u.firstName, u.lastName].filter(Boolean).join(' ') || 'User'}
            </Link>
            <div className="text-xs font-mono text-gray-600">{u.phone || u.email || '-'}</div>
          </div>
        ) : (
          <span className="text-sm text-gray-600 whitespace-nowrap">{r.payment?.organization?.name || '-'}</span>
        );
      },
    },
    {
      header: 'Amount',
      cellClassName: 'whitespace-nowrap',
      cell: (r: AdminRefundRow) => (
        <span className="text-sm font-semibold text-gray-900 whitespace-nowrap">
          {r.currency} {r.amount}
        </span>
      ),
    },
    {
      header: 'Reason',
      cell: (r: AdminRefundRow) => <span className="text-sm text-gray-600">{r.reason || '-'}</span>,
    },
    {
      header: 'Status',
      cellClassName: 'whitespace-nowrap',
      cell: (r: AdminRefundRow) => <StatusBadge status={r.status} />,
    },
    {
      header: 'Created (IST)',
      cellClassName: 'whitespace-nowrap',
      cell: (r: AdminRefundRow) => (
        <span className="text-xs text-gray-600 whitespace-nowrap" suppressHydrationWarning>
          {new Date(r.createdAt).toLocaleString('en-IN', { timeZone: 'Asia/Kolkata' })}
        </span>
      ),
    },
  ];

  return (
    <div className="space-y-4">
      <form
        onSubmit={(e) => {
          e.preventDefault();
          updateParams({ search: searchInput });
        }}
        className="flex gap-2 max-w-md"
      >
        <div className="relative flex-1">
          <Search className="h-4 w-4 text-gray-400 absolute left-3 top-2.5" />
          <input
            type="text"
            className="block w-full rounded-md border border-gray-300 pl-10 px-3 py-2 text-sm"
            placeholder="Search refund ID, payment ID, or reason..."
            value={searchInput}
            onChange={(e) => setSearchInput(e.target.value)}
          />
        </div>
        <button type="submit" className="rounded-md bg-white px-3 py-2 text-sm font-semibold ring-1 ring-gray-300 hover:bg-gray-50">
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
        emptyMessage="No refunds found."
      />
    </div>
  );
}
