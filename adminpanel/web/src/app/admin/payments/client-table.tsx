'use client';

import { useState } from 'react';
import { PaginatedResponse, AdminPaymentRow } from '@/types';
import { DataTable, DataTableColumn } from '@/components/tables/DataTable';
import { StatusBadge } from '@/components/ui/StatusBadge';
import Link from 'next/link';
import { Search } from 'lucide-react';
import { useTableQueryParams } from '@/lib/use-table-query';
import { createRefundAction } from './actions';
import { useConfirm } from '@/components/ui/ConfirmDialogProvider';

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
  const { router, updateParams, handlePageChange, handleLimitChange } = useTableQueryParams();
  const { confirm } = useConfirm();
  const [searchInput, setSearchInput] = useState(search);
  const [refundingId, setRefundingId] = useState<string | null>(null);
  const [msg, setMsg] = useState<string | null>(null);

  const getRemainingRefundableAmount = (p: AdminPaymentRow): number => {
    const totalAmount = parseFloat(p.amount);
    if (!Number.isFinite(totalAmount) || totalAmount <= 0) return 0;
    const refundedSoFar = (p.refunds ?? [])
      .filter((r) => r.status !== 'FAILED')
      .reduce((sum, r) => {
        const val = parseFloat(r.amount);
        return sum + (Number.isFinite(val) ? val : 0);
      }, 0);
    return Math.max(0, Math.round((totalAmount - refundedSoFar) * 100) / 100);
  };

  const handleRefund = async (p: AdminPaymentRow) => {
    const remainingAmount = getRemainingRefundableAmount(p);
    if (remainingAmount <= 0) return;
    const isPartial = p.status === 'PARTIALLY_REFUNDED';
    const confirmed = await confirm({
      title: isPartial ? 'Issue Remaining Refund' : 'Issue Full Refund',
      message: `Issue a refund of ${p.currency} ${remainingAmount} for payment ${p.providerPaymentId || p.id}? This cannot be reversed.`,
      confirmLabel: 'Issue Refund',
      cancelLabel: 'Cancel',
      tone: 'danger',
    });
    if (!confirmed) return;
    setRefundingId(p.id);
    setMsg(null);
    const res = await createRefundAction(p.id, remainingAmount, 'Admin refund');
    if (res?.error) {
      setMsg(res.error);
    } else {
      router.refresh();
    }
    setRefundingId(null);
  };

  const columns: DataTableColumn<AdminPaymentRow>[] = [
    {
      header: 'Payment ID',
      cellClassName: 'whitespace-nowrap',
      cell: (p: AdminPaymentRow) => (
        <div className="whitespace-nowrap">
          <div className="font-mono text-xs font-semibold text-gray-900">{p.providerPaymentId || p.id}</div>
          <div className="text-xs text-gray-500">Order: {p.order?.orderNumber || p.orderId}</div>
        </div>
      ),
    },
    {
      header: 'Customer',
      cellClassName: 'whitespace-nowrap',
      cell: (p: AdminPaymentRow) => {
        const u = p.order?.user;
        if (!u) return <span className="text-xs text-gray-500">{p.organization?.name || '-'}</span>;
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
      header: 'Amount',
      cellClassName: 'whitespace-nowrap',
      cell: (p: AdminPaymentRow) => (
        <span className="text-sm font-semibold text-gray-900 whitespace-nowrap">
          {p.currency} {p.amount}
        </span>
      ),
    },
    {
      header: 'Status',
      cellClassName: 'whitespace-nowrap',
      cell: (p: AdminPaymentRow) => <StatusBadge status={p.status} />,
    },
    {
      header: 'Paid At (IST)',
      cellClassName: 'whitespace-nowrap',
      cell: (p: AdminPaymentRow) => (
        <span className="text-xs text-gray-600 whitespace-nowrap" suppressHydrationWarning>
          {new Date(p.paidAt || p.createdAt).toLocaleString('en-IN', { timeZone: 'Asia/Kolkata' })}
        </span>
      ),
    },
    {
      header: 'Actions',
      cellClassName: 'whitespace-nowrap',
      cell: (p: AdminPaymentRow) => {
        const remainingAmount = getRemainingRefundableAmount(p);
        return canRefund &&
          (p.status === 'SUCCESSFUL' || p.status === 'PARTIALLY_REFUNDED') &&
          remainingAmount > 0 ? (
          <button
            type="button"
            disabled={refundingId === p.id}
            onClick={() => handleRefund(p)}
            className="whitespace-nowrap text-xs font-semibold text-indigo-600 hover:text-indigo-900 disabled:opacity-50"
          >
            {refundingId === p.id
              ? 'Refunding...'
              : p.status === 'PARTIALLY_REFUNDED'
              ? 'Refund Remaining'
              : 'Refund Full'}
          </button>
        ) : (
          <span className="text-xs text-gray-400">-</span>
        );
      },
    },
  ];

  return (
    <div className="space-y-4">
      {msg && <div className="rounded-md bg-red-50 p-3 text-sm text-red-700">{msg}</div>}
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
            placeholder="Search payment ID, order #, phone, or email..."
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
          <option value="SUCCESSFUL">SUCCESSFUL</option>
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
        emptyMessage="No payments found."
      />
    </div>
  );
}
