import { Metadata } from 'next';
import { fetchApi } from '@/lib/api/client';
import { getErrorMessage, getErrorStatus } from '@/lib/errors';
import { PaginatedResponse } from '@/types';
import { DEFAULT_PAGE_LIMIT, parsePositiveInt } from '@/lib/pagination';
import { SubscriptionsClientTable, AdminSubscriptionRow } from './client-table';

export const metadata: Metadata = {
  title: 'Subscriptions | Admin Panel',
};

export default async function SubscriptionsPage({
  searchParams,
}: {
  searchParams: Promise<{ page?: string; limit?: string; search?: string; status?: string }>;
}) {
  const params = await searchParams;
  const page = parsePositiveInt(params.page, 1);
  const limit = parsePositiveInt(params.limit, DEFAULT_PAGE_LIMIT, { min: 1, max: 100 });
  const search = params.search || '';
  const status = params.status || '';

  let response: PaginatedResponse<AdminSubscriptionRow> | null = null;
  let errorMsg = null;

  try {
    const query = new URLSearchParams();
    query.set('page', page.toString());
    query.set('limit', limit.toString());
    if (search) query.set('search', search);
    if (status) query.set('status', status);

    response = await fetchApi<PaginatedResponse<AdminSubscriptionRow>>(
      `/api/v1/admin/subscriptions?${query.toString()}`,
    );
  } catch (error: unknown) {
    if (getErrorStatus(error) === 403) {
      errorMsg = 'You do not have permission to view subscriptions.';
    } else {
      errorMsg = getErrorMessage(error, 'Failed to load subscriptions.');
    }
  }

  return (
    <div className="space-y-6">
      <div className="flex items-center justify-between">
        <div>
          <h1 className="text-2xl font-bold text-gray-900">Subscriptions & Trials</h1>
          <p className="text-sm text-gray-500 mt-1">
            View recorded subscriptions and adjust days, expiry dates, or status. Users on their initial complimentary trial also appear on the Users page.
          </p>
        </div>
      </div>

      {errorMsg ? (
        <div className="rounded-md bg-red-50 p-4">
          <p className="text-sm text-red-800">{errorMsg}</p>
        </div>
      ) : (
        <SubscriptionsClientTable initialData={response!} search={search} selectedStatus={status} />
      )}
    </div>
  );
}
