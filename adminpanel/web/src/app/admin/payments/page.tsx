import { Metadata } from 'next';
import { fetchApi } from '@/lib/api/client';
import { PaginatedResponse, CurrentAdminUser, AdminPaymentRow } from '@/types';
import { hasPermission, AdminPermissions } from '@/lib/permissions/helpers';
import { DEFAULT_PAGE_LIMIT, parsePositiveInt } from '@/lib/pagination';
import { PaymentsClientTable } from './client-table';

export const metadata: Metadata = {
  title: 'Payments | Admin Panel',
};

export default async function PaymentsPage({
  searchParams,
}: {
  searchParams: Promise<{ page?: string; limit?: string; search?: string; status?: string }>;
}) {
  const params = await searchParams;
  const page = parsePositiveInt(params.page, 1);
  const limit = parsePositiveInt(params.limit, DEFAULT_PAGE_LIMIT, { min: 1, max: 100 });
  const search = params.search || '';
  const status = params.status || '';

  const query = new URLSearchParams({ page: page.toString(), limit: limit.toString() });
  if (search) query.set('search', search);
  if (status) query.set('status', status);

  let errorMsg = null;
  let response: PaginatedResponse<AdminPaymentRow> | null = null;

  const [userRes, paymentsRes] = await Promise.allSettled([
    fetchApi<CurrentAdminUser>('/api/v1/admin/me'),
    fetchApi<PaginatedResponse<AdminPaymentRow>>(`/api/v1/admin/payments?${query.toString()}`),
  ]);

  const user = userRes.status === 'fulfilled' ? userRes.value : null;
  const canRefund = user ? hasPermission(user, AdminPermissions.REFUNDS_CREATE) : false;

  if (paymentsRes.status === 'fulfilled') {
    response = paymentsRes.value;
  } else {
    const err = paymentsRes.reason as { message?: string } | undefined;
    errorMsg = err?.message || 'Failed to load payments.';
  }

  return (
    <div className="space-y-6">
      <div>
        <h1 className="text-2xl font-bold text-gray-900">Payments</h1>
        <p className="text-sm text-gray-500 mt-1">
          Search Razorpay payment transactions and process full or partial refunds.
        </p>
      </div>

      {errorMsg ? (
        <div className="rounded-md bg-red-50 p-4 text-sm text-red-800">{errorMsg}</div>
      ) : (
        <PaymentsClientTable
          initialData={response!}
          search={search}
          selectedStatus={status}
          canRefund={canRefund}
        />
      )}
    </div>
  );
}
