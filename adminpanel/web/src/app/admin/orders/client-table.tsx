'use client';

import { useRouter, usePathname, useSearchParams } from 'next/navigation';
import { useState, useCallback } from 'react';
import { PaginatedResponse, AdminOrderRow } from '@/types';
import { DataTable } from '@/components/tables/DataTable';
import { StatusBadge } from '@/components/ui/StatusBadge';
import Link from 'next/link';
import { Search } from 'lucide-react';

export function OrdersClientTable({
  initialData,
  search,
  selectedStatus = '',
}: {
  initialData: PaginatedResponse<AdminOrderRow>;
  search: string;
  selectedStatus?: string;
}) {
  const router = useRouter();
  const pathname = usePathname();
  const searchParams = useSearchParams();
  const [searchInput, setSearchInput] = useState(search);

  const createQueryString = useCallback(
    (updates: Record<string, string>) => {
      const params = new URLSearchParams(searchParams.toString());
      Object.entries(updates).forEach(([k, v]) => {
        if (v) params.set(k, v);
        else params.delete(k);
      });
      if ('search' in updates || 'status' in updates) params.delete('page');
      return params.toString();
    },
    [searchParams],
  );

  const columns = [
    {
      header: 'Order Number',
      cell: (order: AdminOrderRow) => (
        <div>
          <div className="font-mono text-sm font-semibold text-gray-900">{order.orderNumber}</div>
          <div className="text-xs font-mono text-gray-500">{order.providerOrderId || '-'}</div>
        </div>
      ),
    },
    {
      header: 'Customer',
      cell: (order: AdminOrderRow) => {
        const u = order.user;
        if (!u) return <span className="text-sm text-gray-400">-</span>;
        return (
          <div>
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
      cell: (order: AdminOrderRow) => (
        <span className="text-sm font-semibold text-gray-900">
          {order.currency} {order.totalAmount}
        </span>
      ),
    },
    {
      header: 'Status',
      cell: (order: AdminOrderRow) => <StatusBadge status={order.status} />,
    },
    {
      header: 'Created (IST)',
      cell: (order: AdminOrderRow) => (
        <span className="text-xs text-gray-600" suppressHydrationWarning>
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
          router.push(pathname + '?' + createQueryString({ search: searchInput }));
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
          onChange={(e) => router.push(pathname + '?' + createQueryString({ status: e.target.value }))}
          className="rounded-md border border-gray-300 bg-white px-3 py-2 text-sm"
        >
          <option value="">All Statuses</option>
          <option value="PAID">PAID</option>
          <option value="PENDING">PENDING</option>
          <option value="FAILED">FAILED</option>
          <option value="REFUNDED">REFUNDED</option>
        </select>
        <button type="submit" className="rounded-md bg-white px-3 py-2 text-sm font-semibold ring-1 ring-gray-300">
          Search
        </button>
      </form>

      <DataTable
        data={initialData?.data || []}
        columns={columns}
        pagination={initialData?.meta}
        onPageChange={(page) => router.push(pathname + '?' + createQueryString({ page: String(page) }))}
        rowKey={(row) => row.id}
        emptyMessage="No orders found."
      />
    </div>
  );
}
