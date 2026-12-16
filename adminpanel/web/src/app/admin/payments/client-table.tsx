'use client';

import { useRouter, usePathname, useSearchParams } from 'next/navigation';
import { useState, useCallback } from 'react';
import { PaginatedResponse, AdminPaymentRow } from '@/types';
import { DataTable } from '@/components/tables/DataTable';
import { StatusBadge } from '@/components/ui/StatusBadge';
import Link from 'next/link';
import { Search } from 'lucide-react';
import { createRefundAction } from './actions';

export function PaymentsClientTable({
  initialData,
  search,
  selectedStatus = '',
  canRefund,
}: {
  initialData: PaginatedResponse<AdminPaymentRow>;
  search: string;
  selectedStatus?: string;
  canRefund: boolean;
}) {
  const router = useRouter();
  const pathname = usePathname();
  const searchParams = useSearchParams();
  const [searchInput, setSearchInput] = useState(search);
  const [refundingId, setRefundingId] = useState<string | null>(null);
  const [msg, setMsg] = useState<string | null>(null);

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

  const handleRefund = async (p: AdminPaymentRow) => {
    const amount = parseFloat(p.amount);
    if (!window.confirm(`Issue full refund of ${p.currency} ${amount} for payment ${p.providerPaymentId || p.id}?`)) return;
    setRefundingId(p.id);
    setMsg(null);
    const res = await createRefundAction(p.id, amount, 'Admin refund');
    if (res?.error) {
      setMsg(res.error);
    } else {
      router.refresh();
    }
    setRefundingId(null);
  };

  const columns = [
    {
      header: 'Payment ID',
      cell: (p: AdminPaymentRow) => (
        <div>
          <div className="font-mono text-xs font-semibold text-gray-900">{p.providerPaymentId || p.id}</div>
          <div className="text-xs text-gray-500">Order: {p.order?.orderNumber || p.orderId}</div>
        </div>
      ),
    },
    {
      header: 'Customer',
      cell: (p: AdminPaymentRow) => {
        const u = p.order?.user;
        if (!u) return <span className="text-xs text-gray-500">{p.organization?.name || '-'}</span>;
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
      header: 'Amount',
      cell: (p: AdminPaymentRow) => (
        <span className="text-sm font-semibold text-gray-900">
          {p.currency} {p.amount}
        </span>
      ),
    },
    {
      header: 'Status',
      cell: (p: AdminPaymentRow) => <StatusBadge status={p.status} />,
    },
    {
      header: 'Paid At (IST)',
      cell: (p: AdminPaymentRow) => (
        <span className="text-xs text-gray-600" suppressHydrationWarning>
          {new Date(p.paidAt || p.createdAt).toLocaleString('en-IN', { timeZone: 'Asia/Kolkata' })}
        </span>
      ),
    },
    {
      header: 'Actions',
      cell: (p: AdminPaymentRow) =>
        canRefund && (p.status === 'SUCCESSFUL' || p.status === 'PARTIALLY_REFUNDED') ? (
          <button
            type="button"
            disabled={refundingId === p.id}
            onClick={() => handleRefund(p)}
            className="text-xs font-semibold text-indigo-600 hover:text-indigo-900 disabled:opacity-50"
          >
            {refundingId === p.id ? 'Refunding...' : 'Refund Full'}
          </button>
        ) : (
          <span className="text-xs text-gray-400">-</span>
        ),
    },
  ];

  return (
    <div className="space-y-4">
      {msg && <div className="rounded-md bg-red-50 p-3 text-sm text-red-700">{msg}</div>}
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
            placeholder="Search payment ID, order #, phone, or email..."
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
          <option value="SUCCESSFUL">SUCCESSFUL</option>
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
        emptyMessage="No payments found."
      />
    </div>
  );
}
