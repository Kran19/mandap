import { Metadata } from 'next';
import Link from 'next/link';
import { notFound } from 'next/navigation';
import { fetchApi } from '@/lib/api/client';
import { getErrorMessage, getErrorStatus } from '@/lib/errors';
import { assertSafeId } from '@/lib/validation/id';
import { AuditLog } from '@/types';
import { ArrowLeft } from 'lucide-react';

export const metadata: Metadata = {
  title: 'Audit Log Details | Admin Panel',
};

export default async function AuditLogDetailPage({
  params,
}: {
  params: Promise<{ id: string }>;
}) {
  const resolvedParams = await params;
  let safeId: string;
  try {
    safeId = assertSafeId(resolvedParams.id, 'audit log ID');
  } catch {
    notFound();
  }

  let auditLog: AuditLog | null = null;
  let errorMsg = null;

  try {
    auditLog = await fetchApi<AuditLog>(`/api/v1/admin/audit-logs/${safeId}`);
  } catch (error: unknown) {
    const status = getErrorStatus(error);
    if (status === 404) {
      notFound();
    } else if (status === 403) {
      errorMsg = 'You do not have permission to view this audit log.';
    } else {
      errorMsg = getErrorMessage(error, 'Failed to load audit log.');
    }
  }

  if (errorMsg) {
    return (
      <div className="space-y-6">
        <div className="rounded-md bg-red-50 p-4 text-sm text-red-800">{errorMsg}</div>
        <Link href="/admin/audit-logs" className="text-blue-600 hover:underline inline-flex items-center">
          <ArrowLeft className="w-4 h-4 mr-1" /> Back to Audit Logs
        </Link>
      </div>
    );
  }

  if (!auditLog) return null;

  const actorId = auditLog.actorUserId || auditLog.adminId;

  return (
    <div className="space-y-6 max-w-4xl">
      <div className="flex items-center gap-4">
        <Link href="/admin/audit-logs" className="text-gray-500 hover:text-gray-900">
          <ArrowLeft className="w-5 h-5" />
        </Link>
        <h1 className="text-2xl font-bold text-gray-900">Audit Log Details</h1>
      </div>

      <div className="bg-white shadow-sm ring-1 ring-gray-900/5 sm:rounded-xl">
        <div className="px-4 py-6 sm:p-8">
          <dl className="grid grid-cols-1 sm:grid-cols-2 gap-x-4 gap-y-8">
            <div className="sm:col-span-1">
              <dt className="text-sm font-medium text-gray-500">ID</dt>
              <dd className="mt-1 text-xs font-mono text-gray-900">{auditLog.id}</dd>
            </div>
            <div className="sm:col-span-1">
              <dt className="text-sm font-medium text-gray-500">Action</dt>
              <dd className="mt-1 text-sm text-gray-900 font-mono bg-gray-100 p-1 rounded inline-block">
                {auditLog.action}
              </dd>
            </div>
            <div className="sm:col-span-1">
              <dt className="text-sm font-medium text-gray-500">Actor User</dt>
              <dd className="mt-1 text-sm text-gray-900">
                {auditLog.actorUser && actorId ? (
                  <Link href={`/admin/users/${actorId}`} className="text-blue-600 hover:underline">
                    {[auditLog.actorUser.firstName, auditLog.actorUser.lastName].filter(Boolean).join(' ')}{' '}
                    ({auditLog.actorUser.phone || auditLog.actorUser.email})
                  </Link>
                ) : (
                  actorId || 'System'
                )}
              </dd>
            </div>
            <div className="sm:col-span-1">
              <dt className="text-sm font-medium text-gray-500">Timestamp (IST)</dt>
              <dd className="mt-1 text-sm text-gray-900" suppressHydrationWarning>
                {new Date(auditLog.createdAt).toLocaleString('en-IN', { timeZone: 'Asia/Kolkata' })}
              </dd>
            </div>
            <div className="sm:col-span-1">
              <dt className="text-sm font-medium text-gray-500">Resource Type</dt>
              <dd className="mt-1 text-sm text-gray-900">{auditLog.resourceType || '-'}</dd>
            </div>
            <div className="sm:col-span-1">
              <dt className="text-sm font-medium text-gray-500">Resource ID</dt>
              <dd className="mt-1 text-sm text-gray-900 font-mono text-xs">{auditLog.resourceId || '-'}</dd>
            </div>
            {auditLog.metadata && (
              <div className="sm:col-span-2">
                <dt className="text-sm font-medium text-gray-500">Metadata</dt>
                <dd className="mt-1 text-xs text-gray-900 bg-gray-50 p-4 rounded-md overflow-x-auto">
                  <pre>{JSON.stringify(auditLog.metadata, null, 2)}</pre>
                </dd>
              </div>
            )}
            <div className="sm:col-span-2">
              <dt className="text-sm font-medium text-gray-500">Before</dt>
              <dd className="mt-1 text-xs text-gray-900 bg-gray-50 p-4 rounded-md overflow-x-auto">
                <pre>{auditLog.before ? JSON.stringify(auditLog.before, null, 2) : 'None'}</pre>
              </dd>
            </div>
            <div className="sm:col-span-2">
              <dt className="text-sm font-medium text-gray-500">After</dt>
              <dd className="mt-1 text-xs text-gray-900 bg-gray-50 p-4 rounded-md overflow-x-auto">
                <pre>{auditLog.after ? JSON.stringify(auditLog.after, null, 2) : 'None'}</pre>
              </dd>
            </div>
          </dl>
        </div>
      </div>
    </div>
  );
}
