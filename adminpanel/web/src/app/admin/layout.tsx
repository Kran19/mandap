import { cookies } from 'next/headers';
import { redirect } from 'next/navigation';
import Link from 'next/link';
import { getCurrentAdminUser } from '@/lib/api/client';
import { hasActiveAdminRole } from '@/lib/api/config';
import { getErrorStatus } from '@/lib/errors';
import {
  ADMIN_LAST_ACTIVE_COOKIE,
  decodeJwtPayload,
  signClearSessionToken,
  verifyAdminLastActive,
} from '@/lib/auth/session';
import { CurrentAdminUser } from '@/types';
import AdminShell from '@/components/layout/AdminShell';

export default async function AdminLayout({
  children,
}: {
  children: React.ReactNode;
}) {
  let user: CurrentAdminUser | null = null;
  let authFailed = false;
  let transientError = false;

  try {
    user = await getCurrentAdminUser();
  } catch (error: unknown) {
    const status = getErrorStatus(error);
    if (status === 401 || status === 403) {
      authFailed = true;
    } else {
      transientError = true;
    }
  }

  const cookieStore = await cookies();
  const cookieSubject = decodeJwtPayload(
    cookieStore.get('refreshToken')?.value || cookieStore.get('accessToken')?.value,
  )?.sub;

  if (authFailed || (!transientError && (!user || !hasActiveAdminRole(user.roles)))) {
    const clearToken = await signClearSessionToken(user?.id ?? cookieSubject);
    redirect(`/api/auth/clear-session?t=${encodeURIComponent(clearToken)}`);
  }

  if (transientError || !user) {
    const signOutToken = await signClearSessionToken(cookieSubject);
    return (
      <div className="flex min-h-screen items-center justify-center bg-gray-50 p-6">
        <div className="max-w-md rounded-xl border border-gray-200 bg-white p-6 text-center shadow-sm">
          <h2 className="text-lg font-semibold text-gray-900">Service Temporarily Unavailable</h2>
          <p className="mt-2 text-sm text-gray-600">
            Could not reach the authentication server to verify your session. Your session was preserved.
          </p>
          <div className="mt-4 flex justify-center gap-3">
            <Link
              href="/admin"
              className="rounded-lg bg-slate-900 px-4 py-2 text-sm font-medium text-white hover:bg-slate-800"
            >
              Retry
            </Link>
            <a
              href={`/api/auth/clear-session?t=${encodeURIComponent(signOutToken)}`}
              className="rounded-lg border border-gray-300 px-4 py-2 text-sm font-medium text-gray-700 hover:bg-gray-50"
            >
              Sign Out
            </a>
          </div>
        </div>
      </div>
    );
  }

  const rawLastActive = cookieStore.get(ADMIN_LAST_ACTIVE_COOKIE)?.value;
  const sessionStartMs = await verifyAdminLastActive(rawLastActive, user.id);

  if (sessionStartMs === null) {
    const clearToken = await signClearSessionToken(user.id);
    redirect(`/api/auth/clear-session?t=${encodeURIComponent(clearToken)}`);
  }

  return (
    <div className="flex h-screen bg-gray-50 overflow-hidden">
      <AdminShell user={user} sessionStartMs={sessionStartMs}>
        {children}
      </AdminShell>
    </div>
  );
}
