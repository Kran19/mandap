import { Metadata } from 'next';
import { fetchApi } from '@/lib/api/client';
import { PaginatedResponse } from '@/types';
import Link from 'next/link';

export const metadata: Metadata = {
  title: 'Usage Metrics | Admin Panel',
};

export default async function UsagePage({
  searchParams,
}: {
  searchParams: Promise<{ page?: string; metric?: string }>;
}) {
  const params = await searchParams;
  const page = parseInt(params.page || '1', 10);
  const metric = params.metric || '';

  let response: PaginatedResponse<any> | null = null;
  let errorMsg: string | null = null;

  try {
    const query = new URLSearchParams({ page: page.toString(), limit: '25' });
    if (metric) query.set('metric', metric);
    response = await fetchApi<PaginatedResponse<any>>(`/api/v1/admin/usage?${query.toString()}`);
  } catch (error: any) {
    errorMsg = error.status === 403 ? 'You do not have permission to view usage metrics.' : error.message || 'Failed to load usage metrics.';
  }

  const rows = response?.data || [];

  return (
    <div className="space-y-6">
      <div>
        <h1 className="text-2xl font-bold text-gray-900">Usage Metrics</h1>
        <p className="text-sm text-gray-500 mt-1">Metered organization usage recorded across projects and exports.</p>
      </div>

      {errorMsg ? (
        <div className="rounded-md bg-red-50 p-4 text-sm text-red-800">{errorMsg}</div>
      ) : (
        <div className="bg-white rounded-xl shadow-sm ring-1 ring-gray-900/5 overflow-hidden">
          <table className="min-w-full divide-y divide-gray-200">
            <thead className="bg-gray-50">
              <tr>
                <th className="px-6 py-3 text-left text-xs font-semibold text-gray-500 uppercase">Organization</th>
                <th className="px-6 py-3 text-left text-xs font-semibold text-gray-500 uppercase">Metric</th>
                <th className="px-6 py-3 text-left text-xs font-semibold text-gray-500 uppercase">Value</th>
                <th className="px-6 py-3 text-left text-xs font-semibold text-gray-500 uppercase">Updated (IST)</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-gray-200 bg-white">
              {rows.map((u: any) => (
                <tr key={u.id}>
                  <td className="px-6 py-4 text-sm font-medium text-blue-600">
                    <Link href={`/admin/organizations/${u.organizationId}`} className="hover:underline">
                      {u.organization?.name || u.organizationId}
                    </Link>
                  </td>
                  <td className="px-6 py-4 text-sm font-mono text-gray-800">{u.metric}</td>
                  <td className="px-6 py-4 text-sm font-semibold text-gray-900">{u.value}</td>
                  <td className="px-6 py-4 text-xs text-gray-500">
                    {new Date(u.updatedAt).toLocaleString('en-IN', { timeZone: 'Asia/Kolkata' })}
                  </td>
                </tr>
              ))}
              {rows.length === 0 && (
                <tr>
                  <td colSpan={4} className="px-6 py-8 text-center text-sm text-gray-500">
                    No usage metrics recorded yet.
                  </td>
                </tr>
              )}
            </tbody>
          </table>
        </div>
      )}
    </div>
  );
}
