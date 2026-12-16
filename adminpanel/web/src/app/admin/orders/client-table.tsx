'use client';

import { useState } from 'react';
import { PaginatedResponse, AdminOrderRow } from '@/types';
import { DataTable, DataTableColumn } from '@/components/tables/DataTable';
import { StatusBadge } from '@/components/ui/StatusBadge';
import Link from 'next/link';
import { Search } from 'lucide-react';
import { useTableQueryParams } from '@/lib/use-table-query';

export function OrdersClientTable({
  initialData,
  search,
  selectedStatus = '',
}: {
  initialData: PaginatedResponse<AdminOrderRow>;
  search: string;
  selectedStatus?: string;
}) {
  const { updateParams, handlePageChange, handleLimitChange } = useTableQueryParams();
  const [searchInput, setSearchInput] = useState(search);

  const columns: DataTableColumn<AdminOrderRow>[] = [
    {
      header: 'Order Number',
      cellClassName: 'whitespace-nowrap',
      cell: (order: AdminOrderRow) => (
        <div className="whitespace-nowrap">
          <div className="font-mono text-sm font-semibold text-gray-900">{order.orderNumber}</div>
          <div className="text-xs font-mono text-gray-500">{order.providerOrderId || '-'}</div>
        </div>
      ),
    },
    {
      header: 'Customer',
      cellClassName: 'whitespace-nowrap',
      cell: (order: AdminOrderRow) => {
        const u = order.user;
        if (!u) return <span className="text-sm text-gray-400">-</span>;
        return (
          <div className="whitespace-nowrap">
            <Link href={`/admin/users/${u.id}`} className="text-sm font-medium text-blue-600 hover:underline">
              {[u.firstName, u.lastName].filter(Boolean).join(' ') || 'User'}
            </Link>
            <div className="text-xs font-mono text-gray-600">{u.phone || u.email || '-'}</div>
          </div>
        );
      },
    },
    {
      header: 'Description',
      cell: (order: AdminOrderRow) => (
        <span className="text-sm text-gray-700">
          {order.items?.[0]?.description || order.organization?.name || '-'}
        </span>
      ),
    },
    {
      header: 'Total',
      cellClassName: 'whitespace-nowrap',
      cell: (order: AdminOrderRow) => (
        <span className="text-sm font-semibold text-gray-900 whitespace-nowrap">
          {order.currency} {order.totalAmount}
        </span>
      ),
    },
    {
      header: 'Status',
      cellClassName: 'whitespace-nowrap',
      cell: (order: AdminOrderRow) => <StatusBadge status={order.status} />,
    },
    {
      header: 'Created (IST)',
      cellClassName: 'whitespace-nowrap',
      cell: (order: AdminOrderRow) => (
        <span className="text-xs text-gray-600 whitespace-nowrap" suppressHydrationWarning>
          {new Date(order.createdAt).toLocaleString('en-IN', { timeZone: 'Asia/Kolkata' })}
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
        className="flex flex-wrap gap-2 max-w-2xl"
      >
        <div className="relative flex-1 min-w-[220px]">
          <Search className="h-4 w-4 text-gray-400 absolute left-3 top-2.5" />
          <input
            type="text"
            className="block w-full rounded-md border border-gray-300 pl-10 px-3 py-2 text-sm"
            placeholder="Search order #, provider ID, phone, or email..."
            value={searchInput}
            onChange={(e) => setSearchInput(e.target.value)}
          />
        </div>
        <select
          value={selectedStatus}
          onChange={(e) => updateParams({ status: e.target.value })}
          className="rounded-md border border-gray-300 bg-white px-3 py-2 text-sm"
        >
          <option value="">All Statuses</option>
          <option value="PAID">PAID</option>
          <option value="PENDING">PENDING</option>
          <option value="FAILED">FAILED</option>
          <option value="REFUNDED">REFUNDED</option>
        </select>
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
        emptyMessage="No orders found."
      />
    </div>
  );
}
