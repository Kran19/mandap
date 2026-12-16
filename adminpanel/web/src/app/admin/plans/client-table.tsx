'use client';

import { useState } from 'react';
import { PaginatedResponse, Plan } from '@/types';
import { DataTable, DataTableColumn } from '@/components/tables/DataTable';
import { StatusBadge } from '@/components/ui/StatusBadge';
import Link from 'next/link';
import { Search } from 'lucide-react';
import { useTableQueryParams } from '@/lib/use-table-query';
import { deletePlanAction } from './[id]/actions';
import { useConfirm } from '@/components/ui/ConfirmDialogProvider';

export function PlansClientTable({ initialData, search }: { initialData: PaginatedResponse<Plan>; search: string }) {
  const { router, updateParams, handlePageChange, handleLimitChange } = useTableQueryParams();
  const { confirm } = useConfirm();

  const [searchInput, setSearchInput] = useState(search);
  const [deletingId, setDeletingId] = useState<string | null>(null);
  const [msg, setMsg] = useState<string | null>(null);

  const handleSearch = (e: React.FormEvent) => {
    e.preventDefault();
    updateParams({ search: searchInput });
  };

  const handleDelete = async (plan: Plan) => {
    const confirmed = await confirm({
      title: 'Delete or Archive Plan',
      message: `Are you sure you want to delete or archive "${plan.name}"? Active subscribers will remain intact if archived.`,
      confirmLabel: 'Delete Plan',
      cancelLabel: 'Keep Plan',
      tone: 'danger',
    });
    if (!confirmed) return;
    setDeletingId(plan.id);
    setMsg(null);
    const res = await deletePlanAction(plan.id);
    if (res?.error) {
      setMsg(res.error);
    } else {
      router.refresh();
    }
    setDeletingId(null);
  };

  const columns: DataTableColumn<Plan>[] = [
    {
      header: 'Name',
      cellClassName: 'min-w-[180px]',
      cell: (plan: Plan) => (
        <div>
          <Link href={`/admin/plans/${plan.id}`} className="whitespace-nowrap font-medium text-blue-600 hover:underline">
            {plan.name}
          </Link>
          {plan.description && <div className="text-xs text-gray-500">{plan.description}</div>}
        </div>
      ),
    },
    { header: 'Slug', accessorKey: 'slug' as keyof Plan, cellClassName: 'whitespace-nowrap font-mono text-xs' },
    {
      header: 'Monthly Price',
      cellClassName: 'whitespace-nowrap',
      cell: (plan: Plan) => (
        <div className="text-sm whitespace-nowrap">
          <span className="font-semibold text-gray-900">
            {plan.currency} {plan.monthlyPrice}
          </span>
          {plan.monthlyCompareAtPrice && (
            <span className="ml-2 text-xs text-gray-400 line-through">
              {plan.currency} {plan.monthlyCompareAtPrice}
            </span>
          )}
        </div>
      ),
    },
    {
      header: 'Yearly Price',
      cellClassName: 'whitespace-nowrap',
      cell: (plan: Plan) => (
        <div className="text-sm whitespace-nowrap">
          <span className="font-semibold text-gray-900">
            {plan.currency} {plan.yearlyPrice}
          </span>
          {plan.yearlyCompareAtPrice && (
            <span className="ml-2 text-xs text-gray-400 line-through">
              {plan.currency} {plan.yearlyCompareAtPrice}
            </span>
          )}
          {plan.yearlyBadgeText && (
            <span className="ml-2 inline-flex rounded bg-amber-100 px-1.5 py-0.5 text-[10px] font-bold text-amber-800">
              {plan.yearlyBadgeText}
            </span>
          )}
        </div>
      ),
    },
    {
      header: 'Trial Days',
      cellClassName: 'whitespace-nowrap',
      cell: (plan: Plan) => (
        <span className="text-sm text-gray-700 whitespace-nowrap">{plan.trialDays ? `${plan.trialDays}d` : 'Global Default'}</span>
      ),
    },
    {
      header: 'Status',
      cellClassName: 'whitespace-nowrap',
      cell: (plan: Plan) => <StatusBadge status={plan.status} />,
    },
    {
      header: 'Actions',
      cellClassName: 'whitespace-nowrap',
      cell: (plan: Plan) => (
        <div className="flex items-center gap-3 whitespace-nowrap">
          <Link href={`/admin/plans/${plan.id}`} className="text-sm font-medium text-blue-600 hover:text-blue-900">
            Edit Pricing
          </Link>
          <button
            type="button"
            onClick={() => handleDelete(plan)}
            disabled={deletingId === plan.id}
            className="text-sm font-medium text-red-600 hover:text-red-900 disabled:opacity-50"
          >
            {deletingId === plan.id ? '...' : 'Archive'}
          </button>
        </div>
      ),
    },
  ];

  return (
    <div className="space-y-4">
      {msg && <div className="rounded-md bg-red-50 p-3 text-sm text-red-700">{msg}</div>}
      <form onSubmit={handleSearch} className="flex gap-2 max-w-sm">
        <div className="relative flex-1">
          <div className="pointer-events-none absolute inset-y-0 left-0 flex items-center pl-3">
            <Search className="h-4 w-4 text-gray-400" />
          </div>
          <input
            type="text"
            className="block w-full rounded-md border border-gray-300 pl-10 px-3 py-2 text-sm focus:border-blue-500 focus:outline-none focus:ring-1 focus:ring-blue-500"
            placeholder="Search plans..."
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
        emptyMessage={search ? 'No plans found matching your search.' : 'No plans found.'}
      />
    </div>
  );
}
