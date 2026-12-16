'use client';

import { useRouter, usePathname, useSearchParams } from 'next/navigation';
import { useState, useCallback } from 'react';
import { PaginatedResponse, Organization } from '@/types';
import { DataTable } from '@/components/tables/DataTable';
import { StatusBadge } from '@/components/ui/StatusBadge';
import Link from 'next/link';
import { Search } from 'lucide-react';

export function OrganizationsClientTable({
  initialData,
  search,
}: {
  initialData: PaginatedResponse<Organization>;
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

  const handleSearch = (e: React.FormEvent) => {
    e.preventDefault();
    router.push(pathname + '?' + createQueryString('search', searchInput));
  };

  const handlePageChange = (page: number) => {
    router.push(pathname + '?' + createQueryString('page', page.toString()));
  };

  const columns = [
    {
      header: 'Name',
      cell: (org: Organization) => (
        <div>
          <Link href={`/admin/organizations/${org.id}`} className="font-medium hover:underline text-blue-600">
            {org.name}
          </Link>
          <div className="text-xs text-gray-500 font-mono">{org.slug}</div>
        </div>
      ),
    },
    {
      header: 'Owner / Phone',
      cell: (org: Organization) => {
        const owner = org.members?.[0]?.user;
        if (!owner) return <span className="text-xs text-gray-400">-</span>;
        return (
          <div>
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
      cell: (org: Organization) => (
        <span className="text-xs text-gray-600">
          {org._count?.members ?? 0} members • {org._count?.projects ?? 0} projects
        </span>
      ),
    },
    {
      header: 'Subscription',
      cell: (org: Organization) => {
        const sub = org.subscriptions?.[0];
        return sub ? (
          <StatusBadge status={sub.status} />
        ) : (
          <span className="text-xs text-gray-400">Fallback Trial</span>
        );
      },
    },
    {
      header: 'Status',
      cell: (org: Organization) => <StatusBadge status={org.status} />,
    },
    {
      header: 'Created',
      cell: (org: Organization) => (
        <span suppressHydrationWarning>
          {new Date(org.createdAt).toLocaleDateString('en-GB', { timeZone: 'Asia/Kolkata' })}
        </span>
      ),
    },
    {
      header: 'Actions',
      cell: (org: Organization) => (
        <Link href={`/admin/organizations/${org.id}`} className="text-sm text-blue-600 hover:text-blue-900">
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
        rowKey={(row) => row.id}
        emptyMessage={search ? 'No organizations found matching your search.' : 'No organizations found.'}
      />
    </div>
  );
}
