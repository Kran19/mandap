'use client';

import { useRouter, usePathname, useSearchParams } from 'next/navigation';
import { useState, useCallback } from 'react';
import { PaginatedResponse } from '@/types';
import { DataTable } from '@/components/tables/DataTable';
import Link from 'next/link';
import { Search, CalendarPlus, SlidersHorizontal, X } from 'lucide-react';
import { extendSubscriptionAction } from './actions';

export interface AdminSubscriptionRow {
  id: string;
  organizationId: string;
  status: string;
  computedStatus?: string;
  remainingDays?: number;
  isFreeTrial?: boolean;
  provider?: string;
  currentPeriodStart?: string | null;
  currentPeriodEnd?: string | null;
  plan?: { id: string; name: string; slug: string } | null;
  organization?: { id: string; name: string } | null;
  ownerUser?: {
    id: string;
    firstName: string | null;
    lastName: string | null;
    email: string | null;
    phone: string | null;
  } | null;
}

export function SubscriptionsClientTable({
  initialData,
  search,
  selectedStatus = '',
}: {
  initialData: PaginatedResponse<AdminSubscriptionRow>;
  search: string;
  selectedStatus?: string;
}) {
  const router = useRouter();
  const pathname = usePathname();
  const searchParams = useSearchParams();

  const [searchInput, setSearchInput] = useState(search);
  const [extendingId, setExtendingId] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [success, setSuccess] = useState<string | null>(null);

  // Modal state for full adjustment
  const [editingRow, setEditingRow] = useState<AdminSubscriptionRow | null>(null);
  const [mode, setMode] = useState<'add' | 'set_days' | 'set_end_date' | 'set_status'>('add');
  const [days, setDays] = useState('15');
  const [exactEndDate, setExactEndDate] = useState('');
  const [statusTarget, setStatusTarget] = useState<'TRIALING' | 'ACTIVE' | 'EXPIRED' | 'CANCELLED'>('TRIALING');
  const [reason, setReason] = useState('');

  const createQueryString = useCallback(
    (updates: Record<string, string>) => {
      const params = new URLSearchParams(searchParams.toString());
      Object.entries(updates).forEach(([name, value]) => {
        if (value) params.set(name, value);
        else params.delete(name);
      });
      if ('search' in updates || 'status' in updates) {
        params.delete('page');
      }
      return params.toString();
    },
    [searchParams],
  );

  const handleSearch = (e: React.FormEvent) => {
    e.preventDefault();
    router.push(pathname + '?' + createQueryString({ search: searchInput }));
  };

  const handlePageChange = (page: number) => {
    router.push(pathname + '?' + createQueryString({ page: page.toString() }));
  };

  const handleExtend = async (row: AdminSubscriptionRow, addDays: number) => {
    const label = row.ownerUser?.phone || row.ownerUser?.email || row.organization?.name || row.id;
    if (!window.confirm(`Add +${addDays} days to subscription for ${label}?`)) return;

    setExtendingId(row.id);
    setError(null);
    setSuccess(null);
    try {
      const res = await extendSubscriptionAction(row.id, addDays, 'TRIALING', 'Extended from Subscriptions page');
      if (res?.error) {
        setError(res.error);
      } else {
        setSuccess(`Added +${addDays} trial days for ${label}.`);
        router.refresh();
      }
    } catch (e: any) {
      setError(e.message || 'Failed to extend subscription.');
    } finally {
      setExtendingId(null);
    }
  };

  const handleModalSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!editingRow) return;

    const parsedDays = parseInt(days, 10);
    setExtendingId(editingRow.id);
    setError(null);
    setSuccess(null);
    try {
      const res = await extendSubscriptionAction(
        editingRow.id,
        Number.isFinite(parsedDays) ? parsedDays : 0,
        statusTarget,
        reason.trim() || `Admin ${mode} from Subscriptions page`,
        {
          mode,
          ...(mode === 'set_end_date' ? { exactEndDate } : {}),
        },
      );
      if (res?.error) {
        setError(res.error);
      } else {
        setEditingRow(null);
        setReason('');
        setSuccess('Subscription updated successfully.');
        router.refresh();
      }
    } catch (e: any) {
      setError(e.message || 'Failed to update subscription.');
    } finally {
      setExtendingId(null);
    }
  };

  const columns = [
    {
      header: 'User / Phone',
      cell: (row: AdminSubscriptionRow) => {
        const u = row.ownerUser;
        if (!u) return <span className="text-sm text-gray-400">-</span>;
        const name = [u.firstName, u.lastName].filter(Boolean).join(' ') || 'Unnamed User';
        return (
          <div className="flex flex-col">
            <Link href={`/admin/users/${u.id}`} className="font-medium text-blue-600 hover:underline">
              {name}
            </Link>
            <span className="font-mono text-xs text-gray-700">{u.phone || u.email || '-'}</span>
          </div>
        );
      },
    },
    {
      header: 'Organization',
      cell: (row: AdminSubscriptionRow) => (
        <Link href={`/admin/organizations/${row.organizationId}`} className="text-sm text-gray-800 hover:underline">
          {row.organization?.name || row.organizationId}
        </Link>
      ),
    },
    {
      header: 'Plan / Provider',
      cell: (row: AdminSubscriptionRow) => (
        <div className="flex flex-col">
          <span className="text-sm font-medium text-gray-900">{row.plan?.name || '-'}</span>
          <span className="text-xs text-gray-500">{row.provider || '-'}</span>
        </div>
      ),
    },
    {
      header: 'Status / Remaining',
      cell: (row: AdminSubscriptionRow) => {
        const status = row.computedStatus || row.status;
        const rem = row.remainingDays ?? 0;
        return (
          <div className="flex items-center gap-2">
            <span
              className={`inline-flex items-center rounded-full px-2 py-0.5 text-xs font-medium ${
                status === 'ACTIVE'
                  ? 'bg-emerald-100 text-emerald-800'
                  : status === 'TRIALING'
                  ? 'bg-amber-100 text-amber-800'
                  : 'bg-red-100 text-red-800'
              }`}
            >
              {status}
            </span>
            {rem > 0 && <span className="text-xs font-semibold text-gray-700">{rem}d left</span>}
          </div>
        );
      },
    },
    {
      header: 'Valid Until (IST)',
      cell: (row: AdminSubscriptionRow) => (
        <span className="text-sm text-gray-600" suppressHydrationWarning>
          {row.currentPeriodEnd
            ? new Date(row.currentPeriodEnd).toLocaleString('en-IN', { timeZone: 'Asia/Kolkata' })
            : '-'}
        </span>
      ),
    },
    {
      header: 'Actions',
      cell: (row: AdminSubscriptionRow) => (
        <div className="flex items-center gap-2">
          <button
            type="button"
            onClick={() => handleExtend(row, 14)}
            disabled={extendingId === row.id}
            className="inline-flex items-center gap-1 rounded bg-amber-600 px-2.5 py-1 text-xs font-semibold text-white hover:bg-amber-500 disabled:opacity-50"
          >
            <CalendarPlus className="h-3.5 w-3.5" />
            +14d Trial
          </button>
          <button
            type="button"
            onClick={() => {
              setEditingRow(row);
              setMode('add');
              setDays('15');
              setStatusTarget((row.computedStatus as any) || 'TRIALING');
            }}
            className="inline-flex items-center gap-1 rounded bg-white px-2.5 py-1 text-xs font-semibold text-gray-800 ring-1 ring-gray-300 hover:bg-gray-50"
          >
            <SlidersHorizontal className="h-3.5 w-3.5" />
            Adjust
          </button>
        </div>
      ),
    },
  ];

  return (
    <div className="space-y-4">
      {success && (
        <div className="rounded-md bg-green-50 p-3 text-sm text-green-800 border border-green-200 flex justify-between">
          <span>{success}</span>
          <button type="button" onClick={() => setSuccess(null)} className="text-xs underline">
            Dismiss
          </button>
        </div>
      )}
      {error && (
        <div className="rounded-md bg-red-50 p-3 text-sm text-red-700 border border-red-200 flex justify-between">
          <span>{error}</span>
          <button type="button" onClick={() => setError(null)} className="text-xs underline">
            Dismiss
          </button>
        </div>
      )}

      <form onSubmit={handleSearch} className="flex flex-wrap gap-2 max-w-2xl">
        <div className="relative flex-1 min-w-[220px]">
          <div className="pointer-events-none absolute inset-y-0 left-0 flex items-center pl-3">
            <Search className="h-4 w-4 text-gray-400" />
          </div>
          <input
            type="text"
            className="block w-full rounded-md border border-gray-300 pl-10 px-3 py-2 text-sm"
            placeholder="Search by phone, name, email, or organization..."
            value={searchInput}
            onChange={(e) => setSearchInput(e.target.value)}
          />
        </div>
        <select
          value={selectedStatus}
          onChange={(e) => router.push(pathname + '?' + createQueryString({ status: e.target.value }))}
          className="rounded-md border border-gray-300 bg-white px-3 py-2 text-sm text-gray-700"
        >
          <option value="">All Statuses</option>
          <option value="TRIALING">TRIALING</option>
          <option value="ACTIVE">ACTIVE</option>
          <option value="EXPIRED">EXPIRED</option>
          <option value="CANCELLED">CANCELLED</option>
        </select>
        <button
          type="submit"
          className="rounded-md bg-white px-3 py-2 text-sm font-semibold text-gray-900 shadow-sm ring-1 ring-inset ring-gray-300 hover:bg-gray-50"
        >
          Search
        </button>
      </form>

      <DataTable
        data={initialData?.data || []}
        columns={columns}
        pagination={initialData?.meta}
        onPageChange={handlePageChange}
        rowKey={(row) => row.id}
        emptyMessage={search ? 'No subscriptions found matching your search.' : 'No recorded subscriptions yet.'}
      />

      {editingRow && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/50 p-4">
          <div className="bg-white rounded-xl max-w-md w-full p-6 space-y-4 shadow-xl">
            <div className="flex items-center justify-between border-b pb-3">
              <h2 className="text-lg font-bold text-gray-900">
                Adjust Subscription ({editingRow.ownerUser?.phone || editingRow.organization?.name})
              </h2>
              <button type="button" onClick={() => setEditingRow(null)}>
                <X className="w-5 h-5 text-gray-400" />
              </button>
            </div>
            <form onSubmit={handleModalSubmit} className="space-y-3">
              <div>
                <label className="block text-xs font-medium text-gray-700 mb-1">Mode</label>
                <select
                  value={mode}
                  onChange={(e) => setMode(e.target.value as any)}
                  className="w-full rounded-md border border-gray-300 px-3 py-2 text-sm bg-white"
                >
                  <option value="add">Add Days (+)</option>
                  <option value="set_days">Set Remaining Days (=)</option>
                  <option value="set_end_date">Set Exact Expiry Date</option>
                  <option value="set_status">Change Status Only</option>
                </select>
              </div>
              {mode === 'set_end_date' ? (
                <div>
                  <label className="block text-xs font-medium text-gray-700 mb-1">End Date (IST)</label>
                  <input
                    required
                    type="date"
                    value={exactEndDate}
                    onChange={(e) => setExactEndDate(e.target.value)}
                    className="w-full rounded-md border border-gray-300 px-3 py-2 text-sm"
                  />
                </div>
              ) : mode !== 'set_status' ? (
                <div>
                  <label className="block text-xs font-medium text-gray-700 mb-1">Days</label>
                  <input
                    required
                    type="number"
                    min={mode === 'set_days' ? 0 : 1}
                    max={3650}
                    value={days}
                    onChange={(e) => setDays(e.target.value)}
                    className="w-full rounded-md border border-gray-300 px-3 py-2 text-sm"
                  />
                </div>
              ) : null}
              <div>
                <label className="block text-xs font-medium text-gray-700 mb-1">Status</label>
                <select
                  value={statusTarget}
                  onChange={(e) => setStatusTarget(e.target.value as any)}
                  className="w-full rounded-md border border-gray-300 px-3 py-2 text-sm bg-white"
                >
                  <option value="TRIALING">TRIALING</option>
                  <option value="ACTIVE">ACTIVE</option>
                  <option value="EXPIRED">EXPIRED</option>
                  <option value="CANCELLED">CANCELLED</option>
                </select>
              </div>
              <div>
                <label className="block text-xs font-medium text-gray-700 mb-1">Reason / Note</label>
                <input
                  type="text"
                  value={reason}
                  onChange={(e) => setReason(e.target.value)}
                  className="w-full rounded-md border border-gray-300 px-3 py-2 text-sm"
                />
              </div>
              <div className="flex justify-end gap-2 pt-3 border-t">
                <button
                  type="button"
                  onClick={() => setEditingRow(null)}
                  className="rounded-md bg-white px-3 py-2 text-sm font-medium text-gray-700 ring-1 ring-gray-300"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  disabled={extendingId === editingRow.id}
                  className="rounded-md bg-blue-600 px-4 py-2 text-sm font-semibold text-white hover:bg-blue-500 disabled:opacity-50"
                >
                  Save Adjustment
                </button>
              </div>
            </form>
          </div>
        </div>
      )}
    </div>
  );
}
