import { Metadata } from 'next';
import { fetchApi } from '@/lib/api/client';
import { getErrorMessage, getErrorStatus } from '@/lib/errors';
import { PaginatedResponse, User } from '@/types';
import { DEFAULT_PAGE_LIMIT, parsePositiveInt } from '@/lib/pagination';
import { UsersClientTable } from './client-table';

export const metadata: Metadata = {
  title: 'Users | Admin Panel',
};

export default async function UsersPage({
  searchParams,
}: {
  searchParams: Promise<{ page?: string; limit?: string; search?: string; status?: string; trialFilter?: string }>;
}) {
  const params = await searchParams;
  const page = parsePositiveInt(params.page, 1);
  const limit = parsePositiveInt(params.limit, DEFAULT_PAGE_LIMIT, { min: 1, max: 100 });
  const search = params.search || '';
  const status = params.status || '';
  const trialFilter = params.trialFilter || 'ALL';

  let response: PaginatedResponse<User> | null = null;
  let errorMsg = null;

  try {
    const query = new URLSearchParams();
    query.set('page', page.toString());
    query.set('limit', limit.toString());
    if (search) query.set('search', search);
    if (status) query.set('status', status);
    if (trialFilter && trialFilter !== 'ALL') query.set('trialFilter', trialFilter);

    response = await fetchApi<PaginatedResponse<User>>(`/api/v1/admin/users?${query.toString()}`);
    if (response?.data) {
      response = {
        ...response,
        data: response.data.map((u) => ({
          id: u.id,
          email: u.email,
          firstName: u.firstName,
          lastName: u.lastName,
          phone: u.phone,
          gender: u.gender ?? null,
          aadhaarNumber: u.aadhaarNumber ? 'VERIFIED' : null,
          aadhaarFrontUrl: null,
          aadhaarBackUrl: null,
          emailVerifiedAt: u.emailVerifiedAt ?? null,
          mobileVerifiedAt: u.mobileVerifiedAt ?? null,
          identityVerifiedAt: u.identityVerifiedAt ?? null,
          status: u.status,
          createdAt: u.createdAt,
          updatedAt: u.updatedAt ?? null,
          lastLoginAt: u.lastLoginAt ?? null,
          subscription: u.subscription,
        })),
      };
    }
  } catch (error: unknown) {
    if (getErrorStatus(error) === 403) {
      errorMsg = 'You do not have permission to view users.';
    } else {
      errorMsg = getErrorMessage(error, 'Failed to load users.');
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
