import { Metadata } from 'next';
import Link from 'next/link';
import { notFound } from 'next/navigation';
import { fetchApi } from '@/lib/api/client';
import { getErrorMessage, getErrorStatus } from '@/lib/errors';
import { assertSafeId } from '@/lib/validation/id';
import { Organization, OrganizationMember, PaginatedResponse } from '@/types';
import { parsePositiveInt } from '@/lib/pagination';
import { StatusBadge } from '@/components/ui/StatusBadge';
import { ArrowLeft } from 'lucide-react';
import MembershipsTable from './MembershipsTable';

export const metadata: Metadata = {
  title: 'Organization Details | Admin Panel',
};

export default async function OrganizationDetailPage({
  params,
  searchParams,
}: {
  params: Promise<{ id: string }>;
  searchParams: Promise<{ page?: string; limit?: string }>;
}) {
  const resolvedParams = await params;
  let safeId: string;
  try {
    safeId = assertSafeId(resolvedParams.id, 'organization ID');
  } catch {
    notFound();
  }
  const resolvedSearchParams = await searchParams;
  const page = parsePositiveInt(resolvedSearchParams.page, 1);
  const limit = parsePositiveInt(resolvedSearchParams.limit, 10, { min: 1, max: 100 });
  
  let organization: Organization | null = null;
  let membershipsResponse: PaginatedResponse<OrganizationMember> | null = null;
  let errorMsg = null;

  try {
    const mQuery = new URLSearchParams({ page: page.toString(), limit: limit.toString() });
    const [orgRes, membersRes] = await Promise.all([
      fetchApi<Organization>(`/api/v1/admin/organizations/${safeId}`),
      fetchApi<PaginatedResponse<OrganizationMember>>(
        `/api/v1/admin/organizations/${safeId}/members?${mQuery.toString()}`,
      ),
    ]);
    organization = orgRes;
    membershipsResponse = membersRes;
  } catch (error: unknown) {
    const status = getErrorStatus(error);
    if (status === 404) {
      notFound();
    } else if (status === 403) {
      errorMsg = "You do not have permission to view this organization.";
    } else {
      errorMsg = getErrorMessage(error, "Failed to load organization.");
    }
  }

  if (errorMsg) {
    return (
      <div className="space-y-6">
        <div className="rounded-md bg-red-50 p-4 text-sm text-red-800">{errorMsg}</div>
        <Link href="/admin/organizations" className="text-blue-600 hover:underline inline-flex items-center">
          <ArrowLeft className="w-4 h-4 mr-1" /> Back to Organizations
        </Link>
      </div>
    );
  }

  if (!organization) return null;

  return (
    <div className="space-y-8 max-w-6xl">
      <div className="flex items-center gap-4">
        <Link href="/admin/organizations" className="text-gray-500 hover:text-gray-900">
          <ArrowLeft className="w-5 h-5" />
        </Link>
        <h1 className="text-2xl font-bold text-gray-900">Organization: {organization.name}</h1>
        <StatusBadge status={organization.status} />
      </div>

      <div className="bg-white shadow-sm ring-1 ring-gray-900/5 sm:rounded-xl">
        <div className="px-4 py-6 sm:p-8">
          <dl className="grid grid-cols-1 sm:grid-cols-2 gap-x-4 gap-y-8">
            <div className="sm:col-span-1">
              <dt className="text-sm font-medium text-gray-500">ID</dt>
              <dd className="mt-1 text-sm text-gray-900">{organization.id}</dd>
            </div>
            <div className="sm:col-span-1">
              <dt className="text-sm font-medium text-gray-500">Slug</dt>
              <dd className="mt-1 text-sm text-gray-900">{organization.slug}</dd>
            </div>
            <div className="sm:col-span-1">
              <dt className="text-sm font-medium text-gray-500">Status</dt>
              <dd className="mt-1 text-sm text-gray-900">{organization.status}</dd>
            </div>
            <div className="sm:col-span-1">
              <dt className="text-sm font-medium text-gray-500">Created At</dt>
              <dd className="mt-1 text-sm text-gray-900" suppressHydrationWarning>{new Date(organization.createdAt).toLocaleString()}</dd>
            </div>
          </dl>
        </div>
      </div>

      <div>
        <h2 className="text-xl font-bold text-gray-900 mb-4">Memberships</h2>
        {membershipsResponse ? (
          <MembershipsTable 
            organizationId={organization.id} 
            initialData={membershipsResponse} 
          />
        ) : (
          <p className="text-sm text-gray-500">Memberships could not be loaded.</p>
        )}
      </div>
    </div>
  );
}
