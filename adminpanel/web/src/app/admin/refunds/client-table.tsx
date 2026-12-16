'use client';

import { useRouter, usePathname, useSearchParams } from 'next/navigation';
import { useState, useCallback } from 'react';
import { PaginatedResponse, AdminRefundRow } from '@/types';
import { DataTable } from '@/components/tables/DataTable';
import { StatusBadge } from '@/components/ui/StatusBadge';
import Link from 'next/link';
import { Search } from 'lucide-react';

export function RefundsClientTable({
  initialData,
  search,
}: {
  initialData: PaginatedResponse<AdminRefundRow>;
  search: string;
}) {
  const router = useRouter();
  const pathname = usePathname();
  const searchParams = useSearchParams();
  const [searchInput, setSearchInput] = useState(search);

  const createQueryString = useCallback(
    (name: string, value: string) => {
      const params = new URLSearchParams(searchParams.toString());
      if (value) params.set(name, value);
      else params.delete(name);
      return params.toString();
    },
    [searchParams],
  );

  const columns = [
    {
      header: 'Refund ID',
      cell: (r: AdminRefundRow) => (
        <span className="font-mono text-xs font-semibold text-gray-900">{r.providerRefundId || r.id}</span>
      ),
    },
    {
      header: 'Customer / Organization',
      cell: (r: AdminRefundRow) => {
        const u = r.payment?.order?.user;
        return u ? (
          <div>
            <Link href={`/admin/users/${u.id}`} className="text-sm font-medium text-blue-600 hover:underline">
              {[u.firstName, u.lastName].filter(Boolean).join(' ') || 'User'}
            </Link>
            <div className="text-xs font-mono text-gray-600">{u.phone || u.email || '-'}</div>
          </div>
        ) : (
          <span className="text-sm text-gray-600">{r.payment?.organization?.name || '-'}</span>
        );
      },
    },
    {
      header: 'Amount',
      cell: (r: AdminRefundRow) => (
        <span className="text-sm font-semibold text-gray-900">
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
      cell: (r: AdminRefundRow) => <StatusBadge status={r.status} />,
    },
    {
      header: 'Created (IST)',
      cell: (r: AdminRefundRow) => (
        <span className="text-xs text-gray-600" suppressHydrationWarning>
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
          router.push(pathname + '?' + createQueryString('search', searchInput));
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
        <button type="submit" className="rounded-md bg-white px-3 py-2 text-sm font-semibold ring-1 ring-gray-300">
          Search
        </button>
      </form>

      <DataTable
        data={initialData?.data || []}
        columns={columns}
        pagination={initialData?.meta}
        onPageChange={(page) => router.push(pathname + '?' + createQueryString('page', String(page)))}
        rowKey={(row) => row.id}
        emptyMessage="No refunds found."
      />
    </div>
  );
}
