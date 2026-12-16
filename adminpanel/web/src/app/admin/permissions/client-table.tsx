'use client';

import { useState } from 'react';
import { DataTable, DataTableColumn } from '@/components/tables/DataTable';
import { Search } from 'lucide-react';
import { useTableQueryParams } from '@/lib/use-table-query';

export function PermissionsClientTable({
  data,
  page = 1,
  limit = 20,
  search = '',
}: {
  data: { action: string }[];
  page?: number;
  limit?: number;
  search?: string;
}) {
  const { updateParams, handlePageChange, handleLimitChange } = useTableQueryParams();
  const [searchInput, setSearchInput] = useState(search);

  const normalizedSearch = search.trim().toLowerCase();
  const filtered = normalizedSearch
    ? data.filter((p) => p.action.toLowerCase().includes(normalizedSearch))
    : data;
  const totalPages = Math.max(1, Math.ceil(filtered.length / limit));
  const safePage = Math.min(Math.max(1, page), totalPages);
  const start = (safePage - 1) * limit;
  const pagedData = filtered.slice(start, start + limit);

  const columns: DataTableColumn<{ action: string }>[] = [
    {
      header: 'Permission Action',
      cellClassName: 'font-mono text-xs font-semibold text-gray-900 whitespace-nowrap',
      accessorKey: 'action',
    },
  ];

  return (
    <div className="space-y-4">
      <form
        onSubmit={(e) => {
          e.preventDefault();
          updateParams({ search: searchInput });
        }}
        className="flex gap-2 max-w-sm"
      >
        <div className="relative flex-1">
          <div className="pointer-events-none absolute inset-y-0 left-0 flex items-center pl-3">
            <Search className="h-4 w-4 text-gray-400" />
          </div>
          <input
            type="text"
            className="block w-full rounded-md border border-gray-300 pl-10 px-3 py-2 text-sm focus:border-blue-500 focus:outline-none focus:ring-1 focus:ring-blue-500"
            placeholder="Search permissions..."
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
        data={pagedData}
        columns={columns}
        pagination={{ total: filtered.length, page: safePage, limit }}
        onPageChange={handlePageChange}
        onLimitChange={handleLimitChange}
        rowKey={(row) => row.action}
        emptyMessage={search ? 'No permissions found matching your search.' : 'No permissions found.'}
      />
    </div>
  );
}
