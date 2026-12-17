import { Metadata } from 'next';
import { fetchApi } from '@/lib/api/client';
import { getErrorMessage } from '@/lib/errors';
import { DashboardStats } from '@/types';
import Link from 'next/link';
import {
  Users,
  Building2,
  Briefcase,
  Sparkles,
  CreditCard,
  AlertTriangle,
  IndianRupee,
  MessageSquareCode,
  Clock,
} from 'lucide-react';

export const metadata: Metadata = {
  title: 'Dashboard | Admin Panel',
};

export default async function DashboardPage() {
  let stats: DashboardStats | null = null;
  let errorMsg: string | null = null;

  try {
    stats = await fetchApi<DashboardStats>('/api/v1/admin/dashboard-stats');
  } catch (error: unknown) {
    errorMsg = getErrorMessage(error, 'Failed to load dashboard metrics.');
  }

  const cards = [
    {
      name: 'Total Users',
      stat: stats?.usersTotal ?? 0,
      sub: `${stats?.activePaidSubscriptions ?? 0} paid • ${stats?.expiredUsers ?? 0} expired`,
      icon: Users,
      href: '/admin/users',
      color: 'bg-blue-600',
    },
    {
      name: 'Active Free Trials',
      stat: stats?.activeTrials ?? 0,
      sub: `${stats?.expiringSoon ?? 0} expiring within 3 days`,
      icon: Sparkles,
      href: '/admin/users?trialFilter=TRIALING',
      color: 'bg-amber-600',
    },
    {
      name: 'Paid Subscriptions',
      stat: stats?.activePaidSubscriptions ?? 0,
      sub: `Default trial: ${stats?.defaultFreeTrialDays ?? 15} days`,
      icon: CreditCard,
      href: '/admin/subscriptions',
      color: 'bg-emerald-600',
    },
    {
      name: 'Total Revenue',
      stat: `₹${(stats?.totalRevenue ?? 0).toLocaleString('en-IN')}`,
      sub: `${stats?.paidOrdersCount ?? 0} paid • ${stats?.pendingOrdersCount ?? 0} pending orders`,
      icon: IndianRupee,
      href: '/admin/orders',
      color: 'bg-teal-600',
    },
    {
      name: 'Organizations',
      stat: stats?.orgsTotal ?? 0,
      sub: 'Customer workspaces',
      icon: Building2,
      href: '/admin/organizations',
      color: 'bg-indigo-600',
    },
    {
      name: 'Projects',
      stat: stats?.projectsTotal ?? 0,
      sub: 'Saved layouts & BOMs',
      icon: Briefcase,
      href: '/admin/projects',
      color: 'bg-purple-600',
    },
  ];

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h1 className="text-2xl font-bold text-gray-900">Dashboard</h1>
          <p className="text-sm text-gray-500 mt-0.5">
            Live overview of Mandap Builder users, trials, pricing, and revenue.
          </p>
        </div>
        <div className="flex items-center gap-2">
          <Link
            href="/admin/plans"
            className="rounded-lg bg-white px-3 py-2 text-sm font-medium text-gray-700 ring-1 ring-gray-300 hover:bg-gray-50"
          >
            Manage Plan Prices
          </Link>
          <Link
            href="/admin/settings"
            className="inline-flex items-center gap-1.5 rounded-lg bg-blue-600 px-3 py-2 text-sm font-semibold text-white hover:bg-blue-500"
          >
            <Clock className="w-4 h-4" />
            Default Trial: {stats?.defaultFreeTrialDays ?? 15} Days
          </Link>
        </div>
      </div>

      {errorMsg && (
        <div className="rounded-md bg-red-50 p-4 text-sm text-red-800">{errorMsg}</div>
      )}

      <div className="grid grid-cols-1 gap-5 sm:grid-cols-2 lg:grid-cols-3">
        {cards.map((item) => (
          <div key={item.name} className="relative overflow-hidden rounded-xl bg-white px-5 pt-5 pb-12 shadow-sm ring-1 ring-gray-900/5">
            <dt>
              <div className={`absolute rounded-lg ${item.color} p-3`}>
                <item.icon className="h-6 w-6 text-white" aria-hidden="true" />
              </div>
              <p className="ml-16 truncate text-sm font-medium text-gray-500">{item.name}</p>
            </dt>
            <dd className="ml-16 pb-4">
              <p className="text-2xl font-bold text-gray-900">{item.stat}</p>
              <p className="text-xs text-gray-500 mt-1">{item.sub}</p>
              <div className="absolute inset-x-0 bottom-0 bg-gray-50 px-5 py-3 border-t border-gray-100">
                <Link href={item.href} className="text-sm font-medium text-blue-600 hover:text-blue-500">
                  View details →
                </Link>
              </div>
            </dd>
          </div>
        ))}
      </div>

      <div className="grid grid-cols-1 lg:grid-cols-3 gap-6">
        <div className="lg:col-span-2 bg-white rounded-xl shadow-sm ring-1 ring-gray-900/5 overflow-hidden">
          <div className="px-6 py-4 border-b border-gray-100 flex items-center justify-between">
            <h2 className="text-base font-semibold text-gray-900">Recent Registrations</h2>
            <Link href="/admin/users" className="text-xs font-medium text-blue-600 hover:underline">
              All Users →
            </Link>
          </div>
          <div className="divide-y divide-gray-100">
            {(stats?.recentUsers ?? []).length === 0 ? (
              <div className="px-6 py-8 text-center text-sm text-gray-500">No users registered yet.</div>
            ) : (
              stats!.recentUsers.map((u) => {
                const name = [u.firstName, u.lastName].filter(Boolean).join(' ') || 'Unnamed User';
                return (
                  <div key={u.id} className="px-6 py-3.5 flex items-center justify-between hover:bg-gray-50">
                    <div>
                      <Link href={`/admin/users/${u.id}`} className="text-sm font-medium text-blue-600 hover:underline">
                        {name}
                      </Link>
                      <div className="text-xs text-gray-500 font-mono">
                        {u.phone || '-'} {u.email ? `• ${u.email}` : ''}
                      </div>
                    </div>
                    <div className="text-xs text-gray-500" suppressHydrationWarning>
                      {new Date(u.createdAt).toLocaleDateString('en-GB', { timeZone: 'Asia/Kolkata' })}
                    </div>
                  </div>
                );
              })
            )}
          </div>
        </div>

        <div className="bg-white rounded-xl shadow-sm ring-1 ring-gray-900/5 p-6 space-y-4">
          <h2 className="text-base font-semibold text-gray-900 flex items-center gap-2">
            <MessageSquareCode className="w-5 h-5 text-emerald-600" />
            Verification & Alerts
          </h2>
          <div className="space-y-3 text-sm">
            <div className="flex items-center justify-between py-2 border-b border-gray-100">
              <span className="text-gray-600">SMS OTPs Sent</span>
              <span className="font-semibold text-gray-900">{stats?.smsCount ?? 0}</span>
            </div>
            <div className="flex items-center justify-between py-2 border-b border-gray-100">
              <span className="text-gray-600">Verified Codes</span>
              <span className="font-semibold text-emerald-700">{stats?.verifiedCount ?? 0}</span>
            </div>
            <div className="flex items-center justify-between py-2">
              <span className="text-gray-600 flex items-center gap-1">
                <AlertTriangle className="w-4 h-4 text-amber-500" />
                Expired Accounts
              </span>
              <Link href="/admin/users?trialFilter=EXPIRED" className="font-semibold text-red-600 hover:underline">
                {stats?.expiredUsers ?? 0} view
              </Link>
            </div>
          </div>
        </div>
      </div>
    </div>
  );
}
