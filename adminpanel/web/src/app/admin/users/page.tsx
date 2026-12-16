import { Metadata } from 'next';
import { fetchApi } from '@/lib/api/client';
import { PaginatedResponse, User } from '@/types';
import { UsersClientTable } from './client-table';

export const metadata: Metadata = {
  title: 'Users | Admin Panel',
};

export default async function UsersPage({
  searchParams,
}: {
  searchParams: Promise<{ page?: string; search?: string; status?: string; trialFilter?: string }>;
}) {
  const params = await searchParams;
  const page = parseInt(params.page || '1', 10);
  const search = params.search || '';
  const status = params.status || '';
  const trialFilter = params.trialFilter || 'ALL';

  let response: PaginatedResponse<User> | null = null;
  let errorMsg = null;

  try {
    const query = new URLSearchParams();
    query.set('page', page.toString());
    query.set('limit', '20');
    if (search) query.set('search', search);
    if (status) query.set('status', status);
    if (trialFilter && trialFilter !== 'ALL') query.set('trialFilter', trialFilter);

    response = await fetchApi<PaginatedResponse<User>>(`/api/v1/admin/users?${query.toString()}`);
  } catch (error: any) {
    if (error.status === 403) {
      errorMsg = 'You do not have permission to view users.';
    } else {
      errorMsg = error.message || 'Failed to load users.';
    }
  }

  return (
    <div className="space-y-6">
      <div>
        <h1 className="text-2xl font-bold text-gray-900">Users</h1>
        <p className="text-sm text-gray-500 mt-1">
          Search by phone number, name, email, or Aadhaar, create accounts, edit contact/KYC details, and manage free trials.
        </p>
      </div>

      {errorMsg ? (
        <div className="rounded-md bg-red-50 p-4">
          <p className="text-sm text-red-800">{errorMsg}</p>
        </div>
      ) : (
        <UsersClientTable
          initialData={response!}
          search={search}
          selectedStatus={status}
          selectedTrialFilter={trialFilter}
        />
      )}
    </div>
  );
}
