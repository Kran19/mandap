import { Metadata } from 'next';
import Link from 'next/link';
import { notFound } from 'next/navigation';
import { fetchApi } from '@/lib/api/client';
import { getErrorMessage, getErrorStatus } from '@/lib/errors';
import { assertSafeId } from '@/lib/validation/id';
import { PaginatedResponse, Plan, User } from '@/types';

function maskAadhaarDisplay(aadhaar: string | null | undefined): string {
  if (!aadhaar) return '-';
  if (/^X{4}/i.test(aadhaar)) return aadhaar;
  const digits = aadhaar.replace(/[^0-9]/g, '');
  if (digits.length >= 4) {
    return `XXXX-XXXX-${digits.slice(-4)}`;
  }
  return 'XXXX';
}
import { StatusBadge } from '@/components/ui/StatusBadge';
import { ArrowLeft, CheckCircle2, XCircle } from 'lucide-react';
import UserActions from './UserActions';

export const metadata: Metadata = {
  title: 'User Details | Admin Panel',
};

function VerifiedBadge({ verified, at }: { verified: boolean; at?: string | null }) {
  if (verified) {
    return (
      <span
        className="inline-flex items-center gap-1 rounded-full bg-emerald-50 px-2.5 py-0.5 text-xs font-medium text-emerald-700 ring-1 ring-emerald-200"
        suppressHydrationWarning
      >
        <CheckCircle2 className="w-3.5 h-3.5" />
        Verified{at ? ` (${new Date(at).toLocaleDateString('en-GB', { timeZone: 'Asia/Kolkata' })})` : ''}
      </span>
    );
  }
  return (
    <span className="inline-flex items-center gap-1 rounded-full bg-gray-100 px-2.5 py-0.5 text-xs font-medium text-gray-600">
      <XCircle className="w-3.5 h-3.5 text-gray-400" />
      Unverified
    </span>
  );
}

export default async function UserDetailPage({
  params,
}: {
  params: Promise<{ id: string }>;
}) {
  const resolvedParams = await params;
  let safeId: string;
  try {
    safeId = assertSafeId(resolvedParams.id, 'user ID');
  } catch {
    notFound();
  }

  let user: User | null = null;
  let plans: Plan[] = [];
  let errorMsg = null;

  try {
    const [userRes, plansRes] = await Promise.all([
      fetchApi<User>(`/api/v1/admin/users/${safeId}`),
      fetchApi<PaginatedResponse<Plan>>('/api/v1/admin/plans?limit=50').catch(() => null),
    ]);
    user = userRes;
    plans = plansRes?.data ?? [];
  } catch (error: unknown) {
    const status = getErrorStatus(error);
    if (status === 404) {
      notFound();
    } else if (status === 403) {
      errorMsg = 'You do not have permission to view this user.';
    } else {
      errorMsg = getErrorMessage(error, 'Failed to load user.');
    }
  }

  if (errorMsg) {
    return (
      <div className="space-y-6">
        <div className="rounded-md bg-red-50 p-4 text-sm text-red-800">{errorMsg}</div>
        <Link href="/admin/users" className="text-blue-600 hover:underline inline-flex items-center">
          <ArrowLeft className="w-4 h-4 mr-1" /> Back to Users
        </Link>
      </div>
    );
  }

  if (!user) return null;

  const sub = user.subscription;
  const maskedAadhaar = user.aadhaarNumber ? maskAadhaarDisplay(user.aadhaarNumber) : null;
  const userForActions: User = {
    id: user.id,
    email: user.email,
    firstName: user.firstName,
    lastName: user.lastName,
    phone: user.phone,
    gender: user.gender ?? null,
    aadhaarNumber: maskedAadhaar,
    emailVerifiedAt: user.emailVerifiedAt ?? null,
    mobileVerifiedAt: user.mobileVerifiedAt ?? null,
    identityVerifiedAt: user.identityVerifiedAt ?? null,
    status: user.status,
    createdAt: user.createdAt,
    subscription: user.subscription,
  };

  return (
    <div className="space-y-6 max-w-6xl">
      <div className="flex flex-wrap items-center gap-4">
        <Link href="/admin/users" className="text-gray-500 hover:text-gray-900">
          <ArrowLeft className="w-5 h-5" />
        </Link>
        <h1 className="text-2xl font-bold text-gray-900">
          {[user.firstName, user.lastName].filter(Boolean).join(' ') || user.phone || 'User Details'}
        </h1>
        <StatusBadge status={user.status} />
      </div>

      {/* Overview Card */}
      <div className="bg-white shadow-sm ring-1 ring-gray-900/5 sm:rounded-xl overflow-hidden">
        <div className="px-4 py-6 sm:p-8">
          <dl className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-x-6 gap-y-6">
            <div>
              <dt className="text-xs font-medium text-gray-500 uppercase">User ID</dt>
              <dd className="mt-1 text-xs font-mono text-gray-900 break-all">{user.id}</dd>
            </div>
            <div>
              <dt className="text-xs font-medium text-gray-500 uppercase">Phone Number</dt>
              <dd className="mt-1 text-sm font-mono font-semibold text-gray-900">{user.phone || '-'}</dd>
            </div>
            <div>
              <dt className="text-xs font-medium text-gray-500 uppercase">Email</dt>
              <dd className="mt-1 text-sm text-gray-900">{user.email || '-'}</dd>
            </div>
            <div>
              <dt className="text-xs font-medium text-gray-500 uppercase">Full Name</dt>
              <dd className="mt-1 text-sm text-gray-900">
                {[user.firstName, user.lastName].filter(Boolean).join(' ') || '-'}
              </dd>
            </div>
            <div>
              <dt className="text-xs font-medium text-gray-500 uppercase">Gender</dt>
              <dd className="mt-1 text-sm text-gray-900">{user.gender || '-'}</dd>
            </div>
            <div>
              <dt className="text-xs font-medium text-gray-500 uppercase">Aadhaar / Identity</dt>
              <dd className="mt-1 text-sm font-mono text-gray-900">{maskAadhaarDisplay(user.aadhaarNumber)}</dd>
            </div>
            <div>
              <dt className="text-xs font-medium text-gray-500 uppercase">Mobile Verification</dt>
              <dd className="mt-1">
                <VerifiedBadge verified={Boolean(user.mobileVerifiedAt)} at={user.mobileVerifiedAt} />
              </dd>
            </div>
            <div>
              <dt className="text-xs font-medium text-gray-500 uppercase">Email Verification</dt>
              <dd className="mt-1">
                <VerifiedBadge verified={Boolean(user.emailVerifiedAt)} at={user.emailVerifiedAt} />
              </dd>
            </div>
            <div>
              <dt className="text-xs font-medium text-gray-500 uppercase">Identity Verification</dt>
              <dd className="mt-1">
                <VerifiedBadge verified={Boolean(user.identityVerifiedAt)} at={user.identityVerifiedAt} />
              </dd>
            </div>
            <div>
              <dt className="text-xs font-medium text-gray-500 uppercase">Registered (IST)</dt>
              <dd className="mt-1 text-sm text-gray-900" suppressHydrationWarning>
                {new Date(user.createdAt).toLocaleString('en-IN', { timeZone: 'Asia/Kolkata' })} IST
              </dd>
            </div>
            <div>
              <dt className="text-xs font-medium text-gray-500 uppercase">Last Login (IST)</dt>
              <dd className="mt-1 text-sm text-gray-900" suppressHydrationWarning>
                {user.lastLoginAt
                  ? `${new Date(user.lastLoginAt).toLocaleString('en-IN', { timeZone: 'Asia/Kolkata' })} IST`
                  : 'Never logged in'}
              </dd>
            </div>
            <div>
              <dt className="text-xs font-medium text-gray-500 uppercase">Primary Workspace</dt>
              <dd className="mt-1 text-sm text-gray-900">
                {sub?.organizationId ? (
                  <Link href={`/admin/organizations/${sub.organizationId}`} className="text-blue-600 hover:underline">
                    {sub.organizationName || sub.organizationId}
                  </Link>
                ) : (
                  sub?.organizationName || '-'
                )}
              </dd>
            </div>
            <div>
              <dt className="text-xs font-medium text-gray-500 uppercase">Subscription / Trial Status</dt>
              <dd className="mt-1 flex items-center gap-2">
                <span
                  className={`inline-flex items-center rounded-full px-2.5 py-0.5 text-xs font-semibold ${
                    sub?.subscriptionStatus === 'ACTIVE'
                      ? 'bg-emerald-100 text-emerald-800'
                      : sub?.applicationAccess
                      ? 'bg-amber-100 text-amber-800'
                      : 'bg-red-100 text-red-800'
                  }`}
                >
                  {sub?.subscriptionStatus || 'NONE'}
                </span>
                {sub && sub.remainingDays > 0 && (
                  <span className="text-sm font-semibold text-gray-800">
                    ({sub.remainingDays} days remaining)
                  </span>
                )}
              </dd>
            </div>
            <div>
              <dt className="text-xs font-medium text-gray-500 uppercase">Valid Until (IST)</dt>
              <dd className="mt-1 text-sm text-gray-900" suppressHydrationWarning>
                {sub?.currentPeriodEnd
                  ? `${new Date(sub.currentPeriodEnd).toLocaleString('en-IN', { timeZone: 'Asia/Kolkata' })} IST`
                  : '-'}
              </dd>
            </div>
            <div>
              <dt className="text-xs font-medium text-gray-500 uppercase">Active Plan</dt>
              <dd className="mt-1 text-sm text-gray-900">{sub?.planName || '-'}</dd>
            </div>
          </dl>
        </div>

        <div className="border-t border-gray-900/10 px-4 py-6 sm:px-8 bg-gray-50">
          <UserActions user={userForActions} plans={plans} />
        </div>
      </div>

      {/* Workspaces & Projects */}
      <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
        <div className="bg-white rounded-xl shadow-sm ring-1 ring-gray-900/5 overflow-hidden">
          <div className="px-5 py-4 border-b border-gray-100">
            <h2 className="text-base font-semibold text-gray-900">Workspaces ({user.organizations?.length ?? 0})</h2>
          </div>
          <div className="divide-y divide-gray-100 text-sm">
            {(user.organizations ?? []).length === 0 ? (
              <div className="p-5 text-gray-500">No workspace memberships.</div>
            ) : (
              user.organizations!.map((m) => (
                <div key={m.membershipId} className="p-4 flex items-center justify-between">
                  <div>
                    <Link href={`/admin/organizations/${m.organization.id}`} className="font-medium text-blue-600 hover:underline">
                      {m.organization.name}
                    </Link>
                    <div className="text-xs text-gray-500">
                      Role: {m.role} • {m.organization.memberCount} member(s) • {m.organization.projectCount} project(s)
                    </div>
                  </div>
                  <StatusBadge status={m.organization.status} />
                </div>
              ))
            )}
          </div>
        </div>

        <div className="bg-white rounded-xl shadow-sm ring-1 ring-gray-900/5 overflow-hidden">
          <div className="px-5 py-4 border-b border-gray-100">
            <h2 className="text-base font-semibold text-gray-900">Projects ({user.projects?.length ?? 0})</h2>
          </div>
          <div className="divide-y divide-gray-100 text-sm">
            {(user.projects ?? []).length === 0 ? (
              <div className="p-5 text-gray-500">No saved projects yet.</div>
            ) : (
              user.projects!.map((p) => (
                <div key={p.id} className="p-4 flex items-center justify-between">
                  <div>
                    <Link href={`/admin/projects/${p.id}`} className="font-medium text-blue-600 hover:underline">
                      {p.name}
                    </Link>
                    <div className="text-xs text-gray-500">
                      Versions: {p._count?.versions ?? 0} • Updated{' '}
                      <span suppressHydrationWarning>
                        {new Date(p.updatedAt).toLocaleDateString('en-GB', { timeZone: 'Asia/Kolkata' })}
                      </span>
                    </div>
                  </div>
                  <StatusBadge status={p.status} />
                </div>
              ))
            )}
          </div>
        </div>
      </div>

      {/* Orders, Payments & OTP History */}
      <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
        <div className="bg-white rounded-xl shadow-sm ring-1 ring-gray-900/5 overflow-hidden">
          <div className="px-5 py-4 border-b border-gray-100">
            <h2 className="text-base font-semibold text-gray-900">
              Orders ({user.orders?.length ?? 0}) & Payments ({user.payments?.length ?? 0})
            </h2>
          </div>
          <div className="divide-y divide-gray-100 text-sm">
            {(user.orders ?? []).length === 0 && (user.payments ?? []).length === 0 ? (
              <div className="p-5 text-gray-500">No orders or payments recorded.</div>
            ) : (
              <>
                {(user.orders ?? []).map((o) => (
                  <div key={`order-${o.id}`} className="p-4 flex items-center justify-between">
                    <div>
                      <div className="font-mono font-medium text-gray-900">{o.orderNumber}</div>
                      <div className="text-xs text-gray-500" suppressHydrationWarning>
                        Order • {o.currency} {o.totalAmount} • {new Date(o.createdAt).toLocaleString('en-IN', { timeZone: 'Asia/Kolkata' })}
                      </div>
                    </div>
                    <StatusBadge status={o.status} />
                  </div>
                ))}
                {(user.payments ?? []).map((p) => (
                  <div key={`payment-${p.id}`} className="p-4 flex items-center justify-between bg-gray-50/40">
                    <div>
                      <div className="font-mono font-medium text-gray-900">
                        {p.providerPaymentId || p.providerOrderId || p.id}
                      </div>
                      <div className="text-xs text-gray-500" suppressHydrationWarning>
                        Payment ({p.provider}) • {p.currency} {p.amount} •{' '}
                        {new Date(p.paidAt || p.createdAt).toLocaleString('en-IN', { timeZone: 'Asia/Kolkata' })}
                      </div>
                    </div>
                    <StatusBadge status={p.status} />
                  </div>
                ))}
              </>
            )}
          </div>
        </div>

        <div className="bg-white rounded-xl shadow-sm ring-1 ring-gray-900/5 overflow-hidden">
          <div className="px-5 py-4 border-b border-gray-100">
            <h2 className="text-base font-semibold text-gray-900">OTP & Verification History ({user.verificationLogs?.length ?? 0})</h2>
          </div>
          <div className="divide-y divide-gray-100 text-sm max-h-80 overflow-y-auto">
            {(user.verificationLogs ?? []).length === 0 ? (
              <div className="p-5 text-gray-500">No OTP or email verification logs.</div>
            ) : (
              user.verificationLogs!.map((log) => (
                <div key={log.id} className="p-4 flex items-center justify-between">
                  <div>
                    <div className="font-medium text-gray-900">
                      {log.channel} • {log.purpose} ({log.identifier})
                    </div>
                    <div className="text-xs text-gray-500" suppressHydrationWarning>
                      Attempts: {log.attempts} • {new Date(log.createdAt).toLocaleString('en-IN', { timeZone: 'Asia/Kolkata' })} IST
                    </div>
                  </div>
                  <StatusBadge status={log.status} />
                </div>
              ))
            )}
          </div>
        </div>
      </div>

      {/* Subscription / Trial Audit Events */}
      {(user.subscriptionEvents?.length ?? 0) > 0 && (
        <div className="bg-white rounded-xl shadow-sm ring-1 ring-gray-900/5 overflow-hidden">
          <div className="px-5 py-4 border-b border-gray-100">
            <h2 className="text-base font-semibold text-gray-900">Subscription & Trial Change Log</h2>
          </div>
          <div className="divide-y divide-gray-100 text-sm">
            {user.subscriptionEvents!.map((ev) => (
              <div key={ev.id} className="p-4 flex flex-wrap items-center justify-between gap-2">
                <div>
                  <span className="font-mono text-xs font-semibold bg-gray-100 px-2 py-0.5 rounded">
                    {ev.eventType}
                  </span>
                  <span className="ml-2 text-gray-700">
                    {ev.previousStatus || 'NONE'} → {ev.newStatus || '-'}
                  </span>
                  {ev.metadata?.reason && (
                    <span className="ml-2 text-xs text-gray-500">({ev.metadata.reason})</span>
                  )}
                </div>
                <span className="text-xs text-gray-500" suppressHydrationWarning>
                  {new Date(ev.createdAt).toLocaleString('en-IN', { timeZone: 'Asia/Kolkata' })} IST
                </span>
              </div>
            ))}
          </div>
        </div>
      )}
    </div>
  );
}
