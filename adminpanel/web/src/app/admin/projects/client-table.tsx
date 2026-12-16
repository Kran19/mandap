'use client';

import { useState } from 'react';
import { PaginatedResponse, Project } from '@/types';
import { DataTable, DataTableColumn } from '@/components/tables/DataTable';
import Link from 'next/link';
import { Search } from 'lucide-react';
import { useTableQueryParams } from '@/lib/use-table-query';

export function ProjectsClientTable({ initialData, search }: { initialData: PaginatedResponse<Project>; search: string }) {
  const { updateParams, handlePageChange, handleLimitChange } = useTableQueryParams();
  const [searchInput, setSearchInput] = useState(search);

  const handleSearch = (e: React.FormEvent) => {
    e.preventDefault();
    updateParams({ search: searchInput });
  };

  const columns: DataTableColumn<Project>[] = [
    {
      header: 'Name',
      cellClassName: 'whitespace-nowrap',
      cell: (project: Project) => (
        <div className="font-medium text-gray-900 whitespace-nowrap">
          <Link href={`/admin/projects/${project.id}`} className="hover:underline text-blue-600">
            {project.name}
          </Link>
        </div>
      ),
    },
    {
      header: 'Organization',
      cellClassName: 'whitespace-nowrap',
      cell: (project: Project) => <span className="whitespace-nowrap">{project.organization?.name || '-'}</span>,
    },
    {
      header: 'Created',
      cellClassName: 'whitespace-nowrap',
      cell: (project: Project) => (
        <span className="whitespace-nowrap" suppressHydrationWarning>
          {new Date(project.createdAt).toLocaleDateString('en-GB', { timeZone: 'Asia/Kolkata' })}
        </span>
      ),
    },
    {
      header: 'Actions',
      cellClassName: 'whitespace-nowrap',
      cell: (project: Project) => (
        <Link href={`/admin/projects/${project.id}`} className="whitespace-nowrap text-sm font-medium text-blue-600 hover:text-blue-900">
          View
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
            placeholder="Search projects..."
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
        emptyMessage={search ? 'No projects found matching your search.' : 'No projects found.'}
      />
    </div>
  );
}
