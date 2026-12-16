'use client';

import { useState } from 'react';
import { PaginatedResponse, FeatureFlag } from '@/types';
import { DataTable, DataTableColumn } from '@/components/tables/DataTable';
import Link from 'next/link';
import { Search } from 'lucide-react';
import { useTableQueryParams } from '@/lib/use-table-query';

export function FeatureFlagsClientTable({ initialData, search }: { initialData: PaginatedResponse<FeatureFlag>; search: string }) {
  const { updateParams, handlePageChange, handleLimitChange } = useTableQueryParams();
  const [searchInput, setSearchInput] = useState(search);

  const handleSearch = (e: React.FormEvent) => {
    e.preventDefault();
    updateParams({ search: searchInput });
  };

  const columns: DataTableColumn<FeatureFlag>[] = [
    {
      header: 'Key',
      cellClassName: 'whitespace-nowrap',
      cell: (flag: FeatureFlag) => (
        <div className="font-mono font-medium text-gray-900 whitespace-nowrap">
          <Link href={`/admin/feature-flags/${flag.id}`} className="hover:underline text-blue-600">
            {flag.key}
          </Link>
        </div>
      ),
    },
    {
      header: 'Description',
      cell: (flag: FeatureFlag) => <span className="text-sm text-gray-600">{flag.description || '-'}</span>,
    },
    {
      header: 'Status',
      cellClassName: 'whitespace-nowrap',
      cell: (flag: FeatureFlag) => (
        <span
          className={`inline-flex items-center whitespace-nowrap rounded-md px-2 py-1 text-xs font-medium ${
            flag.enabled
              ? 'bg-green-50 text-green-700 ring-1 ring-inset ring-green-600/20'
              : 'bg-gray-50 text-gray-600 ring-1 ring-inset ring-gray-500/10'
          }`}
        >
          {flag.enabled ? 'Enabled' : 'Disabled'}
        </span>
      ),
    },
    {
      header: 'Updated (IST)',
      cellClassName: 'whitespace-nowrap',
      cell: (flag: FeatureFlag) => (
        <span className="text-xs text-gray-500 whitespace-nowrap" suppressHydrationWarning>
          {new Date(flag.updatedAt).toLocaleString('en-IN', { timeZone: 'Asia/Kolkata' })}
        </span>
      ),
    },
    {
      header: 'Actions',
      cellClassName: 'whitespace-nowrap',
      cell: (flag: FeatureFlag) => (
        <Link href={`/admin/feature-flags/${flag.id}`} className="whitespace-nowrap text-sm font-medium text-blue-600 hover:text-blue-900">
          Edit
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
            className="block w-full rounded-md border border-gray-300 pl-10 px-3 py-2 text-sm focus:border-blue-500 focus:outline-none focus:ring-1 focus:ring-blue-500"
            placeholder="Search flags..."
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
        emptyMessage={search ? 'No flags found matching your search.' : 'No feature flags found.'}
      />
    </div>
  );
}
