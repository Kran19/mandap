import { Metadata } from 'next';
import { fetchApi } from '@/lib/api/client';
import { getErrorMessage, getErrorStatus } from '@/lib/errors';
import { PaginatedResponse, AdminOrderRow } from '@/types';
import { DEFAULT_PAGE_LIMIT, parsePositiveInt } from '@/lib/pagination';
import { OrdersClientTable } from './client-table';

export const metadata: Metadata = {
  title: 'Orders | Admin Panel',
};

export default async function OrdersPage({
  searchParams,
}: {
  searchParams: Promise<{ page?: string; limit?: string; search?: string; status?: string }>;
}) {
  const params = await searchParams;
  const page = parsePositiveInt(params.page, 1);
  const limit = parsePositiveInt(params.limit, DEFAULT_PAGE_LIMIT, { min: 1, max: 100 });
  const search = params.search || '';
  const status = params.status || '';

  let response: PaginatedResponse<AdminOrderRow> | null = null;
  let errorMsg: string | null = null;

  try {
    const query = new URLSearchParams({ page: page.toString(), limit: limit.toString() });
    if (search) query.set('search', search);
    if (status) query.set('status', status);

    response = await fetchApi<PaginatedResponse<AdminOrderRow>>(`/api/v1/admin/orders?${query.toString()}`);
  } catch (error: unknown) {
    errorMsg =
      getErrorStatus(error) === 403
        ? 'You do not have permission to view orders.'
        : getErrorMessage(error, 'Failed to load orders.');
  }

  return (
    <div className="space-y-6">
      <div>
        <h1 className="text-2xl font-bold text-gray-900">Orders</h1>
        <p className="text-sm text-gray-500 mt-1">
          Customer checkout orders linked to Razorpay and user subscriptions.
        </p>
      </div>

      {errorMsg ? (
        <div className="rounded-md bg-red-50 p-4 text-sm text-red-800">{errorMsg}</div>
      ) : (
        <OrdersClientTable initialData={response!} search={search} selectedStatus={status} />
      )}
    </div>
  );
}
