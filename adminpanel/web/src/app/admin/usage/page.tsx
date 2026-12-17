import { Metadata } from 'next';
import { fetchApi } from '@/lib/api/client';
import { getErrorMessage, getErrorStatus } from '@/lib/errors';
import { PaginatedResponse } from '@/types';
import { DEFAULT_PAGE_LIMIT, parsePositiveInt } from '@/lib/pagination';
import { UsageClientTable, UsageMetricRow } from './client-table';

export const metadata: Metadata = {
  title: 'Usage Metrics | Admin Panel',
};

export default async function UsagePage({
  searchParams,
}: {
  searchParams: Promise<{ page?: string; limit?: string; metric?: string }>;
}) {
  const params = await searchParams;
  const page = parsePositiveInt(params.page, 1);
  const limit = parsePositiveInt(params.limit, DEFAULT_PAGE_LIMIT, { min: 1, max: 100 });
  const metric = params.metric || '';

  let response: PaginatedResponse<UsageMetricRow> | null = null;
  let errorMsg: string | null = null;

  try {
    const query = new URLSearchParams({ page: page.toString(), limit: limit.toString() });
    if (metric) query.set('metric', metric);
    response = await fetchApi<PaginatedResponse<UsageMetricRow>>(`/api/v1/admin/usage?${query.toString()}`);
  } catch (error: unknown) {
    errorMsg =
      getErrorStatus(error) === 403
        ? 'You do not have permission to view usage metrics.'
        : getErrorMessage(error, 'Failed to load usage metrics.');
  }

  return (
    <div className="space-y-6">
      <div>
        <h1 className="text-2xl font-bold text-gray-900">Usage Metrics</h1>
        <p className="text-sm text-gray-500 mt-1">Metered organization usage recorded across projects and exports.</p>
      </div>

      {errorMsg ? (
        <div className="rounded-md bg-red-50 p-4 text-sm text-red-800">{errorMsg}</div>
      ) : (
        <UsageClientTable initialData={response!} metric={metric} />
      )}
    </div>
  );
}
