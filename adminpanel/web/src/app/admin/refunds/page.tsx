import { Metadata } from 'next';
import { fetchApi } from '@/lib/api/client';
import { getErrorMessage, getErrorStatus } from '@/lib/errors';
import { PaginatedResponse, AdminRefundRow } from '@/types';
import { DEFAULT_PAGE_LIMIT, parsePositiveInt } from '@/lib/pagination';
import { RefundsClientTable } from './client-table';

export const metadata: Metadata = {
  title: 'Refunds | Admin Panel',
};

export default async function RefundsPage({
  searchParams,
}: {
  searchParams: Promise<{ page?: string; limit?: string; search?: string }>;
}) {
  const params = await searchParams;
  const page = parsePositiveInt(params.page, 1);
  const limit = parsePositiveInt(params.limit, DEFAULT_PAGE_LIMIT, { min: 1, max: 100 });
  const search = params.search || '';

  let response: PaginatedResponse<AdminRefundRow> | null = null;
  let errorMsg: string | null = null;

  try {
    const query = new URLSearchParams({ page: page.toString(), limit: limit.toString() });
    if (search) query.set('search', search);
    response = await fetchApi<PaginatedResponse<AdminRefundRow>>(`/api/v1/admin/refunds?${query.toString()}`);
  } catch (error: unknown) {
    errorMsg =
      getErrorStatus(error) === 403
        ? 'You do not have permission to view refunds.'
        : getErrorMessage(error, 'Failed to load refunds.');
  }

  return (
    <div className="space-y-6">
      <div>
        <h1 className="text-2xl font-bold text-gray-900">Refunds</h1>
        <p className="text-sm text-gray-500 mt-1">Audit trail of issued payment refunds.</p>
      </div>

      {errorMsg ? (
        <div className="rounded-md bg-red-50 p-4 text-sm text-red-800">{errorMsg}</div>
      ) : (
        <RefundsClientTable initialData={response!} search={search} />
      )}
    </div>
  );
}
