'use client';

import { useState } from 'react';
import Link from 'next/link';
import { PaginatedResponse } from '@/types';
import { DataTable, DataTableColumn } from '@/components/tables/DataTable';
import { Search } from 'lucide-react';
import { useTableQueryParams } from '@/lib/use-table-query';

export interface UsageMetricRow {
  id: string;
  organizationId: string;
  metric: string;
  value: number | string;
  updatedAt: string;
  organization?: { id: string; name: string; slug?: string } | null;
}

export function UsageClientTable({
  initialData,
  metric,
}: {
  initialData: PaginatedResponse<UsageMetricRow>;
  metric: string;
}) {
  const { updateParams, handlePageChange, handleLimitChange } = useTableQueryParams();
  const [metricInput, setMetricInput] = useState(metric);

  const handleSearch = (e: React.FormEvent) => {
    e.preventDefault();
    updateParams({ metric: metricInput.trim() });
  };

  const columns: DataTableColumn<UsageMetricRow>[] = [
    {
      header: 'Organization',
      cellClassName: 'whitespace-nowrap',
      cell: (u: UsageMetricRow) => (
        <Link
          href={`/admin/organizations/${u.organizationId}`}
          className="font-medium text-blue-600 hover:underline whitespace-nowrap"
        >
          {u.organization?.name || u.organizationId}
        </Link>
      ),
    },
    {
      header: 'Metric',
      cellClassName: 'font-mono text-sm text-gray-800 whitespace-nowrap',
      accessorKey: 'metric',
    },
    {
      header: 'Value',
      cellClassName: 'font-semibold text-gray-900 whitespace-nowrap',
      cell: (u: UsageMetricRow) => <span className="whitespace-nowrap">{u.value}</span>,
    },
    {
      header: 'Updated (IST)',
      cellClassName: 'whitespace-nowrap',
      cell: (u: UsageMetricRow) => (
        <span className="text-xs text-gray-500 whitespace-nowrap" suppressHydrationWarning>
          {new Date(u.updatedAt).toLocaleString('en-IN', { timeZone: 'Asia/Kolkata' })}
        </span>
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
            className="block w-full rounded-md border border-gray-300 pl-10 px-3 py-2 text-sm focus:border-blue-500 focus:outline-none focus:ring-1 focus:ring-blue-500"
            placeholder="Filter by exact metric key..."
            value={metricInput}
            onChange={(e) => setMetricInput(e.target.value)}
          />
        </div>
        <button
          type="submit"
          className="rounded-md bg-white px-3 py-2 text-sm font-semibold text-gray-900 shadow-sm ring-1 ring-inset ring-gray-300 hover:bg-gray-50"
        >
          Filter
        </button>
      </form>

      <DataTable
        data={initialData?.data || []}
        columns={columns}
        pagination={initialData?.meta}
        onPageChange={handlePageChange}
        onLimitChange={handleLimitChange}
        rowKey={(row) => row.id}
        emptyMessage={metric ? 'No usage metrics found for that metric.' : 'No usage metrics recorded yet.'}
      />
    </div>
  );
}
