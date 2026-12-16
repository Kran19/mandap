'use client';

import { useRouter, usePathname, useSearchParams } from 'next/navigation';
import { useState, useCallback } from 'react';
import { PaginatedResponse, Plan } from '@/types';
import { DataTable } from '@/components/tables/DataTable';
import { StatusBadge } from '@/components/ui/StatusBadge';
import Link from 'next/link';
import { Search } from 'lucide-react';
import { deletePlanAction } from './[id]/actions';

export function PlansClientTable({ initialData, search }: { initialData: PaginatedResponse<Plan>; search: string }) {
  const router = useRouter();
  const pathname = usePathname();
  const searchParams = useSearchParams();

  const [searchInput, setSearchInput] = useState(search);
  const [deletingId, setDeletingId] = useState<string | null>(null);
  const [msg, setMsg] = useState<string | null>(null);

  const createQueryString = useCallback(
    (name: string, value: string) => {
      const params = new URLSearchParams(searchParams.toString());
      if (value) params.set(name, value);
      else params.delete(name);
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

  const handleDelete = async (plan: Plan) => {
    if (!window.confirm(`Delete or archive plan "${plan.name}"?`)) return;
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

  const columns = [
    {
      header: 'Name',
      cell: (plan: Plan) => (
        <div>
          <Link href={`/admin/plans/${plan.id}`} className="font-medium text-blue-600 hover:underline">
            {plan.name}
          </Link>
          {plan.description && <div className="text-xs text-gray-500">{plan.description}</div>}
        </div>
      ),
    },
    { header: 'Slug', accessorKey: 'slug' as keyof Plan },
    {
      header: 'Monthly Price',
      cell: (plan: Plan) => (
        <div className="text-sm">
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
      cell: (plan: Plan) => (
        <div className="text-sm">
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
      cell: (plan: Plan) => (
        <span className="text-sm text-gray-700">{plan.trialDays ? `${plan.trialDays}d` : 'Global Default'}</span>
      ),
    },
    {
      header: 'Status',
      cell: (plan: Plan) => <StatusBadge status={plan.status} />,
    },
    {
      header: 'Actions',
      cell: (plan: Plan) => (
        <div className="flex items-center gap-3">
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
        rowKey={(row) => row.id}
        emptyMessage={search ? 'No plans found matching your search.' : 'No plans found.'}
      />
    </div>
  );
}
