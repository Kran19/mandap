'use client';

import { useState } from 'react';
import { PaginatedResponse, User } from '@/types';
import { DataTable, DataTableColumn } from '@/components/tables/DataTable';
import { StatusBadge } from '@/components/ui/StatusBadge';
import Link from 'next/link';
import { Search, CalendarPlus, UserPlus, Users, CheckCircle2 } from 'lucide-react';
import { useTableQueryParams } from '@/lib/use-table-query';
import { getErrorMessage } from '@/lib/errors';
import { useConfirm } from '@/components/ui/ConfirmDialogProvider';
import { PremiumModal } from '@/components/ui/PremiumModal';
import {
  deleteUser,
  extendUserTrial,
  createUserAction,
  bulkExtendTrialAction,
} from './actions';

export function UsersClientTable({
  initialData,
  search,
  selectedStatus = '',
  selectedTrialFilter = 'ALL',
}: {
  initialData: PaginatedResponse<User>;
  search: string;
  selectedStatus?: string;
  selectedTrialFilter?: string;
}) {
  const { router, updateParams, handlePageChange, handleLimitChange } = useTableQueryParams();
  const { confirm } = useConfirm();

  const [searchInput, setSearchInput] = useState(search);
  const [selectedIds, setSelectedIds] = useState<string[]>([]);
  const [deletingId, setDeletingId] = useState<string | null>(null);
  const [extendingId, setExtendingId] = useState<string | null>(null);
  const [actionError, setActionError] = useState<string | null>(null);
  const [actionSuccess, setActionSuccess] = useState<string | null>(null);

  // Create User Modal State
  const [showCreateModal, setShowCreateModal] = useState(false);
  const [isCreating, setIsCreating] = useState(false);
  const [newPhone, setNewPhone] = useState('');
  const [newEmail, setNewEmail] = useState('');
  const [newPassword, setNewPassword] = useState('');
  const [newFirstName, setNewFirstName] = useState('');
  const [newLastName, setNewLastName] = useState('');
  const [newGender, setNewGender] = useState('');
  const [newAadhaar, setNewAadhaar] = useState('');
  const [newTrialDays, setNewTrialDays] = useState('15');
  const [newSubStatus, setNewSubStatus] = useState<'TRIALING' | 'ACTIVE'>('TRIALING');
  const [newMarkVerified, setNewMarkVerified] = useState(true);

  // Bulk Trial Modal State
  const [showBulkModal, setShowBulkModal] = useState(false);
  const [isBulkRunning, setIsBulkRunning] = useState(false);
  const [bulkScope, setBulkScope] = useState<'selected' | 'all'>('all');
  const [bulkDays, setBulkDays] = useState('15');
  const [bulkStatus, setBulkStatus] = useState<'TRIALING' | 'ACTIVE'>('TRIALING');
  const [bulkReason, setBulkReason] = useState('Admin promotional trial extension');

  const handleSearch = (e: React.FormEvent) => {
    e.preventDefault();
    updateParams({ search: searchInput });
  };

  const toggleSelect = (id: string) => {
    setSelectedIds((prev) =>
      prev.includes(id) ? prev.filter((item) => item !== id) : [...prev, id],
    );
  };

  const toggleSelectAllPage = () => {
    const pageIds = (initialData?.data || []).map((u) => u.id);
    const allSelected = pageIds.length > 0 && pageIds.every((id) => selectedIds.includes(id));
    if (allSelected) {
      setSelectedIds((prev) => prev.filter((id) => !pageIds.includes(id)));
    } else {
      setSelectedIds((prev) => Array.from(new Set([...prev, ...pageIds])));
    }
  };

  const handleQuickExtend = async (user: User, days: number) => {
    const label =
      user.phone ||
      user.email ||
      [user.firstName, user.lastName].filter(Boolean).join(' ') ||
      user.id;
    const confirmed = await confirm({
      title: 'Extend Free Trial',
      message: `Add +${days} days of free trial for ${label}?`,
      confirmLabel: `Add +${days} Days`,
      tone: 'warning',
    });
    if (!confirmed) {
      return;
    }

    setExtendingId(user.id);
    setActionError(null);
    setActionSuccess(null);
    try {
      const res = await extendUserTrial(
        user.id,
        days,
        'TRIALING',
        `Quick +${days}d trial extension from Users table`,
      );
      if (res?.error) {
        setActionError(res.error);
      } else {
        const rem = res?.data?.subscription?.remainingDays;
        setActionSuccess(
          `Added +${days} trial days for ${label}${rem != null ? ` (${rem} days remaining)` : ''}.`,
        );
        router.refresh();
      }
    } catch (err: unknown) {
      setActionError(getErrorMessage(err, 'Failed to extend trial.'));
    } finally {
      setExtendingId(null);
    }
  };

  const handleDeleteUser = async (user: User) => {
    const displayName =
      [user.firstName, user.lastName].filter(Boolean).join(' ') ||
      user.phone ||
      user.email ||
      user.id;
    const confirmed = await confirm({
      title: 'Delete User Permanently',
      message: `Are you sure you want to permanently delete "${displayName}"? This action cannot be undone.`,
      confirmLabel: 'Delete User',
      tone: 'danger',
    });
    if (!confirmed) {
      return;
    }

    setDeletingId(user.id);
    setActionError(null);
    setActionSuccess(null);
    try {
      const res = await deleteUser(user.id);
      if (res?.error) {
        setActionError(res.error);
      } else {
        setActionSuccess(`Deleted user ${displayName}.`);
        router.refresh();
      }
    } catch (err: unknown) {
      setActionError(getErrorMessage(err, 'Failed to delete user.'));
    } finally {
      setDeletingId(null);
    }
  };

  const handleCreateSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setIsCreating(true);
    setActionError(null);
    try {
      const parsedDays = parseInt(newTrialDays, 10);
      const res = await createUserAction({
        phone: newPhone.trim(),
        ...(newEmail.trim() ? { email: newEmail.trim() } : {}),
        password: newPassword,
        ...(newFirstName.trim() ? { firstName: newFirstName.trim() } : {}),
        ...(newLastName.trim() ? { lastName: newLastName.trim() } : {}),
        ...(newGender.trim() ? { gender: newGender.trim() } : {}),
        ...(newAadhaar.trim() ? { aadhaarNumber: newAadhaar.trim() } : {}),
        ...(Number.isFinite(parsedDays) && parsedDays > 0 ? { trialDays: parsedDays } : {}),
        subscriptionStatus: newSubStatus,
        markVerified: newMarkVerified,
      });

      if (res?.error) {
        setActionError(res.error);
      } else {
        setShowCreateModal(false);
        setNewPhone('');
        setNewEmail('');
        setNewPassword('');
        setNewFirstName('');
        setNewLastName('');
        setNewGender('');
        setNewAadhaar('');
        setActionSuccess('User created successfully.');
        router.refresh();
      }
    } catch (err: unknown) {
      setActionError(getErrorMessage(err, 'Failed to create user.'));
    } finally {
      setIsCreating(false);
    }
  };

  const handleBulkSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    const days = parseInt(bulkDays, 10);
    if (!Number.isFinite(days) || days < 1) {
      setActionError('Bulk days must be at least 1.');
      return;
    }
    if (bulkScope === 'selected' && selectedIds.length === 0) {
      setActionError('Select at least one user row or choose "All Active Users".');
      return;
    }

    setIsBulkRunning(true);
    setActionError(null);
    try {
      const res = await bulkExtendTrialAction({
        ...(bulkScope === 'all' ? { applyToAll: true } : { userIds: selectedIds }),
        days,
        status: bulkStatus,
        reason: bulkReason.trim() || 'Bulk extension from Admin Console',
      });
      if (res?.error) {
        setActionError(res.error);
      } else {
        setShowBulkModal(false);
        setSelectedIds([]);
        setActionSuccess(
          `Updated ${res.data?.updatedCount ?? 0} user(s) by +${days} days (${bulkStatus}).`,
        );
        router.refresh();
      }
    } catch (err: unknown) {
      setActionError(getErrorMessage(err, 'Bulk trial update failed.'));
    } finally {
      setIsBulkRunning(false);
    }
  };

  const pageIds = (initialData?.data || []).map((u) => u.id);
  const allPageSelected = pageIds.length > 0 && pageIds.every((id) => selectedIds.includes(id));

  const columns: DataTableColumn<User>[] = [
    {
      header: (
        <input
          type="checkbox"
          checked={allPageSelected}
          onChange={toggleSelectAllPage}
          className="h-4 w-4 rounded border-gray-300 text-blue-600"
          title="Select all on page"
        />
      ),
      headerClassName: 'w-10',
      cellClassName: 'w-10',
      cell: (user: User) => (
        <input
          type="checkbox"
          checked={selectedIds.includes(user.id)}
          onChange={() => toggleSelect(user.id)}
          className="h-4 w-4 rounded border-gray-300 text-blue-600"
        />
      ),
    },
    {
      header: 'Name',
      cellClassName: 'min-w-[175px]',
      cell: (user: User) => {
        const name =
          [user.firstName, user.lastName].filter(Boolean).join(' ') || 'Unnamed User';
        return (
          <div className="space-y-1">
            <Link
              href={`/admin/users/${user.id}`}
              className="block whitespace-nowrap font-medium text-blue-600 hover:underline"
            >
              {name}
            </Link>
            {(user.mobileVerifiedAt || user.gender || user.aadhaarNumber) && (
              <div className="flex flex-wrap items-center gap-1.5 text-[11px] text-gray-500">
                {user.mobileVerifiedAt && (
                  <span className="inline-flex items-center gap-0.5 whitespace-nowrap rounded bg-emerald-50 px-1.5 py-0.5 font-medium text-emerald-700">
                    <CheckCircle2 className="w-3 h-3 shrink-0" />
                    Mobile
                  </span>
                )}
                {user.gender && (
                  <span className="whitespace-nowrap rounded bg-gray-100 px-1.5 py-0.5 text-gray-600">
                    {user.gender}
                  </span>
                )}
                {user.aadhaarNumber && (
                  <span className="whitespace-nowrap rounded bg-indigo-50 px-1.5 py-0.5 font-medium text-indigo-700">
                    KYC
                  </span>
                )}
              </div>
            )}
          </div>
        );
      },
    },
    {
      header: 'Phone',
      cellClassName: 'whitespace-nowrap',
      cell: (user: User) => (
        <span className="font-mono text-sm font-medium text-gray-800 whitespace-nowrap">
          {user.phone || '-'}
        </span>
      ),
    },
    {
      header: 'Email',
      cellClassName: 'max-w-[230px]',
      cell: (user: User) => (
        <span
          className="block truncate text-sm text-gray-600"
          title={user.email || undefined}
        >
          {user.email || '-'}
        </span>
      ),
    },
    {
      header: 'Trial / Subscription',
      cellClassName: 'whitespace-nowrap',
      cell: (user: User) => {
        const sub = user.subscription;
        if (!sub) return <span className="text-xs text-gray-400">Unknown</span>;
        const isActiveOrTrial = sub.applicationAccess;
        return (
          <div className="flex flex-col gap-1 whitespace-nowrap">
            <div className="flex items-center gap-1.5 whitespace-nowrap">
              <span
                className={`inline-flex items-center rounded-full px-2 py-0.5 text-xs font-medium ${
                  sub.subscriptionStatus === 'ACTIVE'
                    ? 'bg-emerald-100 text-emerald-800'
                    : isActiveOrTrial
                    ? 'bg-amber-100 text-amber-800'
                    : 'bg-red-100 text-red-800'
                }`}
              >
                {sub.subscriptionStatus}
              </span>
              {sub.remainingDays > 0 && (
                <span className="text-xs font-semibold text-gray-700 whitespace-nowrap">
                  {sub.remainingDays}d left
                </span>
              )}
            </div>
            {sub.currentPeriodEnd && (
              <span className="text-[11px] text-gray-500 whitespace-nowrap" suppressHydrationWarning>
                Ends{' '}
                {new Date(sub.currentPeriodEnd).toLocaleDateString('en-GB', {
                  timeZone: 'Asia/Kolkata',
                })}{' '}
                IST
              </span>
            )}
          </div>
        );
      },
    },
    {
      header: 'Status',
      cellClassName: 'whitespace-nowrap',
      cell: (user: User) => <StatusBadge status={user.status} />,
    },
    {
      header: 'Created / Login',
      cellClassName: 'whitespace-nowrap',
      cell: (user: User) => (
        <div className="text-xs text-gray-600 whitespace-nowrap space-y-0.5" suppressHydrationWarning>
          <div>
            Reg: {new Date(user.createdAt).toLocaleDateString('en-GB', { timeZone: 'Asia/Kolkata' })}
          </div>
          <div className="text-gray-400">
            Last:{' '}
            {user.lastLoginAt
              ? new Date(user.lastLoginAt).toLocaleDateString('en-GB', { timeZone: 'Asia/Kolkata' })
              : 'Never'}
          </div>
        </div>
      ),
    },
    {
      header: 'Actions',
      cellClassName: 'whitespace-nowrap',
      cell: (user: User) => (
        <div className="flex items-center gap-2.5 whitespace-nowrap">
          <button
            type="button"
            onClick={() => handleQuickExtend(user, 14)}
            disabled={extendingId === user.id || deletingId === user.id}
            className="inline-flex shrink-0 items-center gap-1 whitespace-nowrap rounded-md bg-amber-600 px-2.5 py-1.5 text-xs font-semibold text-white hover:bg-amber-500 disabled:opacity-50"
            title="Add 14 more days of trial"
          >
            <CalendarPlus className="h-3.5 w-3.5 shrink-0" />
            {extendingId === user.id ? 'Adding...' : '+14d Trial'}
          </button>
          <Link
            href={`/admin/users/${user.id}`}
            className="shrink-0 whitespace-nowrap text-sm text-blue-600 hover:text-blue-900 font-medium"
          >
            Manage
          </Link>
          <button
            type="button"
            onClick={() => handleDeleteUser(user)}
            disabled={deletingId === user.id || extendingId === user.id}
            className="shrink-0 whitespace-nowrap text-sm text-red-600 hover:text-red-900 font-medium disabled:opacity-50"
          >
            {deletingId === user.id ? 'Deleting...' : 'Delete'}
          </button>
        </div>
      ),
    },
  ];

  return (
    <div className="space-y-4">
      {actionSuccess && (
        <div className="rounded-md bg-green-50 p-3 text-sm text-green-800 flex justify-between items-center border border-green-200">
          <span>{actionSuccess}</span>
          <button
            type="button"
            onClick={() => setActionSuccess(null)}
            className="text-xs font-semibold text-green-900 ml-4 underline"
          >
            Dismiss
          </button>
        </div>
      )}

      {actionError && (
        <div className="rounded-md bg-red-50 p-3 text-sm text-red-700 flex justify-between items-center border border-red-200">
          <span>{actionError}</span>
          <button
            type="button"
            onClick={() => setActionError(null)}
            className="text-xs font-semibold text-red-800 hover:text-red-950 ml-4 underline"
          >
            Dismiss
          </button>
        </div>
      )}

      {/* Search, Filters, Create & Bulk Action Bar */}
      <div className="flex flex-wrap items-center justify-between gap-3">
        <form onSubmit={handleSearch} className="flex flex-wrap items-center gap-2 flex-1 min-w-[280px]">
          <div className="relative flex-1 min-w-[220px] max-w-sm">
            <div className="pointer-events-none absolute inset-y-0 left-0 flex items-center pl-3">
              <Search className="h-4 w-4 text-gray-400" />
            </div>
            <input
              type="text"
              className="block w-full rounded-md border border-gray-300 pl-10 px-3 py-2 text-sm focus:border-blue-500 focus:outline-none focus:ring-1 focus:ring-blue-500"
              placeholder="Search phone (e.g. 9327699819), name, email, Aadhaar..."
              value={searchInput}
              onChange={(e) => setSearchInput(e.target.value)}
            />
          </div>

          <select
            value={selectedStatus}
            onChange={(e) => updateParams({ status: e.target.value })}
            className="rounded-md border border-gray-300 bg-white px-3 py-2 text-sm text-gray-700"
          >
            <option value="">All Account Status</option>
            <option value="ACTIVE">ACTIVE</option>
            <option value="SUSPENDED">SUSPENDED</option>
          </select>

          <select
            value={selectedTrialFilter}
            onChange={(e) => updateParams({ trialFilter: e.target.value })}
            className="rounded-md border border-gray-300 bg-white px-3 py-2 text-sm text-gray-700"
          >
            <option value="ALL">All Plans / Trials</option>
            <option value="TRIALING">Free Trial Active</option>
            <option value="ACTIVE">Paid Plan Active</option>
            <option value="EXPIRED">Trial / Plan Expired</option>
          </select>

          <button
            type="submit"
            className="rounded-md bg-white px-3 py-2 text-sm font-semibold text-gray-900 shadow-sm ring-1 ring-inset ring-gray-300 hover:bg-gray-50"
          >
            Search
          </button>
        </form>

        <div className="flex items-center gap-2">
          <button
            type="button"
            onClick={() => {
              setBulkScope(selectedIds.length > 0 ? 'selected' : 'all');
              setShowBulkModal(true);
            }}
            className="inline-flex items-center gap-1.5 rounded-md bg-amber-50 px-3 py-2 text-sm font-semibold text-amber-800 ring-1 ring-amber-300 hover:bg-amber-100"
          >
            <Users className="w-4 h-4" />
            Bulk Trial ({selectedIds.length > 0 ? `${selectedIds.length} sel` : 'All'})
          </button>
          <button
            type="button"
            onClick={() => setShowCreateModal(true)}
            className="inline-flex items-center gap-1.5 rounded-md bg-blue-600 px-3 py-2 text-sm font-semibold text-white shadow-sm hover:bg-blue-500"
          >
            <UserPlus className="w-4 h-4" />
            Create User
          </button>
        </div>
      </div>

      <DataTable
        data={initialData?.data || []}
        columns={columns}
        pagination={initialData?.meta}
        onPageChange={handlePageChange}
        onLimitChange={handleLimitChange}
        rowKey={(row) => row.id}
        emptyMessage={search ? 'No users found matching your search.' : 'No users found.'}
      />

      {/* Create User Modal */}
      <PremiumModal
        open={showCreateModal}
        onClose={() => setShowCreateModal(false)}
        title="Create New User"
        subtitle="Provision an account with an initial trial or active plan"
        maxWidthClass="max-w-lg"
        icon={
          <div className="flex h-10 w-10 items-center justify-center rounded-xl bg-blue-50 text-blue-600 ring-1 ring-blue-200/80">
            <UserPlus className="h-5 w-5" />
          </div>
        }
      >
        <form onSubmit={handleCreateSubmit} className="space-y-4">
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <div>
              <label className="block text-xs font-medium text-gray-700 mb-1">
                Phone Number *
              </label>
              <input
                required
                type="tel"
                placeholder="e.g. 9327699819"
                value={newPhone}
                onChange={(e) => setNewPhone(e.target.value)}
                className="w-full rounded-xl border border-gray-300 px-3 py-2 text-sm focus:border-indigo-500 focus:outline-none focus:ring-1 focus:ring-indigo-500"
              />
            </div>
            <div>
              <label className="block text-xs font-medium text-gray-700 mb-1">
                Email (Optional)
              </label>
              <input
                type="email"
                placeholder="user@example.com"
                value={newEmail}
                onChange={(e) => setNewEmail(e.target.value)}
                className="w-full rounded-xl border border-gray-300 px-3 py-2 text-sm focus:border-indigo-500 focus:outline-none focus:ring-1 focus:ring-indigo-500"
              />
            </div>
            <div>
              <label className="block text-xs font-medium text-gray-700 mb-1">First Name</label>
              <input
                type="text"
                value={newFirstName}
                onChange={(e) => setNewFirstName(e.target.value)}
                className="w-full rounded-xl border border-gray-300 px-3 py-2 text-sm focus:border-indigo-500 focus:outline-none focus:ring-1 focus:ring-indigo-500"
              />
            </div>
            <div>
              <label className="block text-xs font-medium text-gray-700 mb-1">Last Name</label>
              <input
                type="text"
                value={newLastName}
                onChange={(e) => setNewLastName(e.target.value)}
                className="w-full rounded-xl border border-gray-300 px-3 py-2 text-sm focus:border-indigo-500 focus:outline-none focus:ring-1 focus:ring-indigo-500"
              />
            </div>
            <div>
              <label className="block text-xs font-medium text-gray-700 mb-1">
                Password * (min 8 chars)
              </label>
              <input
                required
                minLength={8}
                type="password"
                value={newPassword}
                onChange={(e) => setNewPassword(e.target.value)}
                className="w-full rounded-xl border border-gray-300 px-3 py-2 text-sm focus:border-indigo-500 focus:outline-none focus:ring-1 focus:ring-indigo-500"
              />
            </div>
            <div>
              <label className="block text-xs font-medium text-gray-700 mb-1">Gender</label>
              <select
                value={newGender}
                onChange={(e) => setNewGender(e.target.value)}
                className="w-full rounded-xl border border-gray-300 px-3 py-2 text-sm bg-white focus:border-indigo-500 focus:outline-none focus:ring-1 focus:ring-indigo-500"
              >
                <option value="">Not specified</option>
                <option value="MALE">Male</option>
                <option value="FEMALE">Female</option>
                <option value="OTHER">Other</option>
              </select>
            </div>
            <div>
              <label className="block text-xs font-medium text-gray-700 mb-1">
                Aadhaar Number
              </label>
              <input
                type="text"
                value={newAadhaar}
                onChange={(e) => setNewAadhaar(e.target.value)}
                className="w-full rounded-xl border border-gray-300 px-3 py-2 text-sm focus:border-indigo-500 focus:outline-none focus:ring-1 focus:ring-indigo-500"
              />
            </div>
            <div>
              <label className="block text-xs font-medium text-gray-700 mb-1">
                Initial Trial Days
              </label>
              <input
                type="number"
                min={1}
                max={3650}
                value={newTrialDays}
                onChange={(e) => setNewTrialDays(e.target.value)}
                className="w-full rounded-xl border border-gray-300 px-3 py-2 text-sm focus:border-indigo-500 focus:outline-none focus:ring-1 focus:ring-indigo-500"
              />
            </div>
          </div>
          <div className="flex items-center justify-between pt-1">
            <label className="flex items-center gap-2 text-sm text-gray-700">
              <input
                type="checkbox"
                checked={newMarkVerified}
                onChange={(e) => setNewMarkVerified(e.target.checked)}
                className="h-4 w-4 rounded border-gray-300 text-blue-600"
              />
              Mark mobile/email verified immediately
            </label>
            <select
              value={newSubStatus}
              onChange={(e) => setNewSubStatus(e.target.value as 'TRIALING' | 'ACTIVE')}
              className="rounded-xl border border-gray-300 px-2.5 py-1.5 text-sm bg-white"
            >
              <option value="TRIALING">Free Trial</option>
              <option value="ACTIVE">Paid Plan</option>
            </select>
          </div>
          <div className="flex justify-end gap-2.5 pt-4 border-t border-slate-100">
            <button
              type="button"
              onClick={() => setShowCreateModal(false)}
              className="rounded-xl bg-white px-4 py-2 text-sm font-medium text-gray-700 ring-1 ring-inset ring-gray-300 hover:bg-gray-50 transition-colors cursor-pointer"
            >
              Cancel
            </button>
            <button
              type="submit"
              disabled={isCreating}
              className="rounded-xl bg-blue-600 px-4 py-2 text-sm font-semibold text-white hover:bg-blue-700 disabled:opacity-50 shadow-sm shadow-blue-600/20 transition-colors cursor-pointer"
            >
              {isCreating ? 'Creating...' : 'Create User'}
            </button>
          </div>
        </form>
      </PremiumModal>

      {/* Bulk Trial Extension Modal */}
      <PremiumModal
        open={showBulkModal}
        onClose={() => setShowBulkModal(false)}
        title="Bulk Trial / Plan Extension"
        subtitle="Extend active trial or paid days for selected or all active users"
        icon={
          <div className="flex h-10 w-10 items-center justify-center rounded-xl bg-amber-50 text-amber-600 ring-1 ring-amber-200/80">
            <Users className="h-5 w-5" />
          </div>
        }
      >
        <form onSubmit={handleBulkSubmit} className="space-y-4">
          <div>
            <label className="block text-xs font-medium text-gray-700 mb-1">Apply To</label>
            <select
              value={bulkScope}
              onChange={(e) => setBulkScope(e.target.value as 'selected' | 'all')}
              className="w-full rounded-xl border border-gray-300 px-3 py-2 text-sm bg-white focus:border-indigo-500 focus:outline-none focus:ring-1 focus:ring-indigo-500"
            >
              <option value="all">All ACTIVE Users</option>
              <option value="selected" disabled={selectedIds.length === 0}>
                Selected Users ({selectedIds.length})
              </option>
            </select>
          </div>
          <div className="grid grid-cols-2 gap-3">
            <div>
              <label className="block text-xs font-medium text-gray-700 mb-1">Days to Add</label>
              <input
                required
                type="number"
                min={1}
                max={3650}
                value={bulkDays}
                onChange={(e) => setBulkDays(e.target.value)}
                className="w-full rounded-xl border border-gray-300 px-3 py-2 text-sm focus:border-indigo-500 focus:outline-none focus:ring-1 focus:ring-indigo-500"
              />
            </div>
            <div>
              <label className="block text-xs font-medium text-gray-700 mb-1">Grant As</label>
              <select
                value={bulkStatus}
                onChange={(e) => setBulkStatus(e.target.value as 'TRIALING' | 'ACTIVE')}
                className="w-full rounded-xl border border-gray-300 px-3 py-2 text-sm bg-white focus:border-indigo-500 focus:outline-none focus:ring-1 focus:ring-indigo-500"
              >
                <option value="TRIALING">Free Trial</option>
                <option value="ACTIVE">Paid Plan</option>
              </select>
            </div>
          </div>
          <div>
            <label className="block text-xs font-medium text-gray-700 mb-1">Reason / Note</label>
            <input
              type="text"
              value={bulkReason}
              onChange={(e) => setBulkReason(e.target.value)}
              className="w-full rounded-xl border border-gray-300 px-3 py-2 text-sm focus:border-indigo-500 focus:outline-none focus:ring-1 focus:ring-indigo-500"
            />
          </div>
          <div className="flex justify-end gap-2.5 pt-4 border-t border-slate-100">
            <button
              type="button"
              onClick={() => setShowBulkModal(false)}
              className="rounded-xl bg-white px-4 py-2 text-sm font-medium text-gray-700 ring-1 ring-inset ring-gray-300 hover:bg-gray-50 transition-colors cursor-pointer"
            >
              Cancel
            </button>
            <button
              type="submit"
              disabled={isBulkRunning}
              className="rounded-xl bg-amber-600 px-4 py-2 text-sm font-semibold text-white hover:bg-amber-700 disabled:opacity-50 shadow-sm shadow-amber-600/20 transition-colors cursor-pointer"
            >
              {isBulkRunning ? 'Updating...' : 'Apply Bulk Extension'}
            </button>
          </div>
        </form>
      </PremiumModal>
    </div>
  );
}
