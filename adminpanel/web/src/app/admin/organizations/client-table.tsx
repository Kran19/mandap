'use client';

import { useState } from 'react';
import { PaginatedResponse, Organization } from '@/types';
import { DataTable, DataTableColumn } from '@/components/tables/DataTable';
import { StatusBadge } from '@/components/ui/StatusBadge';
import Link from 'next/link';
import { Search } from 'lucide-react';
import { useTableQueryParams } from '@/lib/use-table-query';

export function OrganizationsClientTable({
  initialData,
  search,
}: {
  initialData: PaginatedResponse<Organization>;
  search: string;
}) {
  const { updateParams, handlePageChange, handleLimitChange } = useTableQueryParams();
  const [searchInput, setSearchInput] = useState(search);

  const handleSearch = (e: React.FormEvent) => {
    e.preventDefault();
    updateParams({ search: searchInput });
  };

  const columns: DataTableColumn<Organization>[] = [
    {
      header: 'Name',
      cellClassName: 'min-w-[160px]',
      cell: (org: Organization) => (
        <div>
          <Link href={`/admin/organizations/${org.id}`} className="whitespace-nowrap font-medium hover:underline text-blue-600">
            {org.name}
          </Link>
          <div className="text-xs text-gray-500 font-mono whitespace-nowrap">{org.slug}</div>
        </div>
      ),
    },
    {
      header: 'Owner / Phone',
      cellClassName: 'whitespace-nowrap',
      cell: (org: Organization) => {
        const owner = org.members?.[0]?.user;
        if (!owner) return <span className="text-xs text-gray-400">-</span>;
        return (
          <div className="whitespace-nowrap">
            <Link href={`/admin/users/${owner.id}`} className="text-sm font-medium text-blue-600 hover:underline">
              {[owner.firstName, owner.lastName].filter(Boolean).join(' ') || 'Owner'}
            </Link>
            <div className="text-xs font-mono text-gray-600">{owner.phone || owner.email || '-'}</div>
          </div>
        );
      },
    },
    {
      header: 'Usage',
      cellClassName: 'whitespace-nowrap',
      cell: (org: Organization) => (
        <span className="text-xs text-gray-600 whitespace-nowrap">
          {org._count?.members ?? 0} members • {org._count?.projects ?? 0} projects
        </span>
      ),
    },
    {
      header: 'Subscription',
      cellClassName: 'whitespace-nowrap',
      cell: (org: Organization) => {
        const sub = org.subscriptions?.[0];
        return sub ? (
          <StatusBadge status={sub.status} />
        ) : (
          <span className="text-xs text-gray-400 whitespace-nowrap">Fallback Trial</span>
        );
      },
    },
    {
      header: 'Status',
      cellClassName: 'whitespace-nowrap',
      cell: (org: Organization) => <StatusBadge status={org.status} />,
    },
    {
      header: 'Created',
      cellClassName: 'whitespace-nowrap',
      cell: (org: Organization) => (
        <span className="whitespace-nowrap" suppressHydrationWarning>
          {new Date(org.createdAt).toLocaleDateString('en-GB', { timeZone: 'Asia/Kolkata' })}
        </span>
      ),
    },
    {
      header: 'Actions',
      cellClassName: 'whitespace-nowrap',
      cell: (org: Organization) => (
        <Link href={`/admin/organizations/${org.id}`} className="whitespace-nowrap text-sm font-medium text-blue-600 hover:text-blue-900">
          Manage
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
            placeholder="Search organizations..."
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
        emptyMessage={search ? 'No organizations found matching your search.' : 'No organizations found.'}
      />
    </div>
  );
}
