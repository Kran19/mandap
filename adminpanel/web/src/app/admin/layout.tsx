import { cookies } from 'next/headers';
import { redirect } from 'next/navigation';
import { fetchApi } from '@/lib/api/client';
import { ADMIN_LAST_ACTIVE_COOKIE, decodeJwtPayload } from '@/lib/auth/session';
import { CurrentAdminUser } from '@/types';
import AdminShell from '@/components/layout/AdminShell';

export default async function AdminLayout({
  children,
}: {
  children: React.ReactNode;
}) {
  let user: CurrentAdminUser | null = null;
  let authFailed = false;
  try {
    user = await fetchApi<CurrentAdminUser>('/api/v1/admin/me');
  } catch {
    authFailed = true;
  }

  const hasActiveAdminRole =
    Boolean(user?.roles && Array.isArray(user.roles)) &&
    user!.roles.some((role) => role && role.isActive === true);

  if (authFailed || !user || !hasActiveAdminRole) {
    redirect('/api/auth/clear-session');
  }

  const cookieStore = await cookies();
  const rawLastActive = cookieStore.get(ADMIN_LAST_ACTIVE_COOKIE)?.value;
  const parsedLastActive = rawLastActive ? Number(rawLastActive) : NaN;
  let sessionStartMs: number | null =
    Number.isFinite(parsedLastActive) && parsedLastActive > 0 ? parsedLastActive : null;

  if (sessionStartMs === null) {
    const token =
      cookieStore.get('refreshToken')?.value || cookieStore.get('accessToken')?.value;
    const payload = decodeJwtPayload(token);
    if (payload && typeof payload.iat === 'number' && Number.isFinite(payload.iat)) {
      sessionStartMs = payload.iat * 1000;
    }
  }

  return (
    <div className="flex h-screen bg-gray-50 overflow-hidden">
      <AdminShell user={user} sessionStartMs={sessionStartMs}>
        {children}
      </AdminShell>
    </div>
  );
}
