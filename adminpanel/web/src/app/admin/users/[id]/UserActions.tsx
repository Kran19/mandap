'use client';

import { useState } from 'react';
import { useRouter } from 'next/navigation';
import { Plan, User } from '@/types';
import {
  updateUserStatus,
  updateUserDetails,
  deleteUser,
  extendUserTrial,
  resetUserTrialClaim,
} from './actions';
import { CalendarPlus, Sparkles, UserCog, RotateCcw, Save } from 'lucide-react';
import { getErrorMessage } from '@/lib/errors';
import { useConfirm } from '@/components/ui/ConfirmDialogProvider';

export default function UserActions({ user, plans = [] }: { user: User; plans?: Plan[] }) {
  const router = useRouter();
  const { confirm } = useConfirm();
  const [isSubmitting, setIsSubmitting] = useState(false);
  const [isSavingProfile, setIsSavingProfile] = useState(false);
  const [isDeleting, setIsDeleting] = useState(false);
  const [isExtending, setIsExtending] = useState(false);
  const [isResettingClaim, setIsResettingClaim] = useState(false);

  // Profile Edit State
  const [firstName, setFirstName] = useState(user.firstName || '');
  const [lastName, setLastName] = useState(user.lastName || '');
  const [phone, setPhone] = useState(user.phone || '');
  const [email, setEmail] = useState(user.email || '');
  const [gender, setGender] = useState(user.gender || '');
  const [aadhaarNumber, setAadhaarNumber] = useState('');
  const [newPassword, setNewPassword] = useState('');
  const [mobileVerified, setMobileVerified] = useState(Boolean(user.mobileVerifiedAt));
  const [emailVerified, setEmailVerified] = useState(Boolean(user.emailVerifiedAt));
  const [identityVerified, setIdentityVerified] = useState(Boolean(user.identityVerifiedAt));

  // Trial / Subscription State
  const [subMode, setSubMode] = useState<'add' | 'set_days' | 'set_end_date' | 'set_status'>('add');
  const [customDays, setCustomDays] = useState('15');
  const [exactEndDate, setExactEndDate] = useState('');
  const [targetType, setTargetType] = useState<'TRIALING' | 'ACTIVE' | 'EXPIRED' | 'CANCELLED'>('TRIALING');
  const [selectedPlanId, setSelectedPlanId] = useState(user.subscription?.planId || '');
  const [reason, setReason] = useState('');

  const [error, setError] = useState<string | null>(null);
  const [successMsg, setSuccessMsg] = useState<string | null>(null);

  const isActive = user.status === 'ACTIVE';

  const handleSaveProfile = async (e: React.FormEvent) => {
    e.preventDefault();
    setIsSavingProfile(true);
    setError(null);
    setSuccessMsg(null);
    try {
      const res = await updateUserDetails(user.id, {
        firstName,
        lastName,
        phone,
        email,
        gender,
        ...(aadhaarNumber.trim() ? { aadhaarNumber: aadhaarNumber.trim() } : {}),
        mobileVerified,
        emailVerified,
        identityVerified,
        ...(newPassword.trim() ? { newPassword: newPassword.trim() } : {}),
      });
      if (res?.error) {
        setError(res.error);
      } else {
        setAadhaarNumber('');
        setNewPassword('');
        setSuccessMsg('User details & verification status updated successfully.');
        router.refresh();
      }
    } catch (e: unknown) {
      setError(getErrorMessage(e, 'Failed to save user details.'));
    } finally {
      setIsSavingProfile(false);
    }
  };

  const handleExtend = async (
    days: number,
    statusOverride?: 'TRIALING' | 'ACTIVE' | 'EXPIRED' | 'CANCELLED',
    modeOverride?: 'add' | 'set_days' | 'set_end_date' | 'set_status',
  ) => {
    const effectiveMode = modeOverride ?? subMode;
    const effectiveStatus = statusOverride ?? targetType;

    if (effectiveMode === 'add' && (!Number.isFinite(days) || days < 1)) {
      setError('Please enter at least 1 day when adding days.');
      return;
    }
    if (effectiveMode === 'set_days' && (!Number.isFinite(days) || days < 0)) {
      setError('Please enter 0 or more days.');
      return;
    }
    if (effectiveMode === 'set_end_date' && !exactEndDate) {
      setError('Please pick a target end date.');
      return;
    }

    setIsExtending(true);
    setError(null);
    setSuccessMsg(null);
    try {
      const res = await extendUserTrial(
        user.id,
        Number.isFinite(days) ? days : 0,
        effectiveStatus,
        reason.trim() || `Admin ${effectiveMode} update (${effectiveStatus})`,
        {
          mode: effectiveMode,
          ...(effectiveMode === 'set_end_date' ? { exactEndDate } : {}),
          ...(selectedPlanId ? { planId: selectedPlanId } : {}),
        },
      );
      if (res?.error) {
        setError(res.error);
      } else {
        const sub = res?.data?.subscription;
        setSuccessMsg(
          `Subscription updated! Status: ${sub?.subscriptionStatus ?? effectiveStatus} (${sub?.remainingDays ?? 0} days remaining).`,
        );
        setReason('');
        router.refresh();
      }
    } catch (e: unknown) {
      setError(getErrorMessage(e, 'Failed to update subscription/trial.'));
    } finally {
      setIsExtending(false);
    }
  };

  const handleResetTrialClaim = async () => {
    const confirmed = await confirm({
      title: 'Clear Trial Eligibility Lock',
      message: 'Clear TrialClaim & TrialSetup lock records for this user so they can start a new trial?',
      confirmLabel: 'Clear Records',
      tone: 'warning',
    });
    if (!confirmed) return;
    setIsResettingClaim(true);
    setError(null);
    setSuccessMsg(null);
    try {
      const res = await resetUserTrialClaim(user.id);
      if (res?.error) {
        setError(res.error);
      } else {
        setSuccessMsg('Trial eligibility claim records cleared.');
        router.refresh();
      }
    } catch (e: unknown) {
      setError(getErrorMessage(e, 'Failed to reset trial claim.'));
    } finally {
      setIsResettingClaim(false);
    }
  };

  const handleToggleStatus = async () => {
    const newStatus = isActive ? 'SUSPENDED' : 'ACTIVE';
    const confirmed = await confirm({
      title: isActive ? 'Suspend User Account' : 'Activate User Account',
      message: isActive
        ? 'Are you sure you want to suspend this user? All active sessions will be terminated.'
        : 'Are you sure you want to reactivate this user account?',
      confirmLabel: isActive ? 'Suspend User' : 'Activate User',
      tone: isActive ? 'warning' : 'primary',
    });

    if (!confirmed) return;

    setIsSubmitting(true);
    setError(null);
    setSuccessMsg(null);
    try {
      const res = await updateUserStatus(user.id, newStatus);
      if (res?.error) {
        setError(res.error);
      } else {
        setSuccessMsg(`Account status updated to ${newStatus}.`);
        router.refresh();
      }
    } catch (e: unknown) {
      setError(getErrorMessage(e));
    } finally {
      setIsSubmitting(false);
    }
  };

  const handleDelete = async () => {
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

    setIsDeleting(true);
    setError(null);
    try {
      const res = await deleteUser(user.id);
      if (res?.error) {
        setError(res.error);
        setIsDeleting(false);
      } else {
        router.push('/admin/users');
      }
    } catch (e: unknown) {
      setError(getErrorMessage(e));
      setIsDeleting(false);
    }
  };

  return (
    <div className="space-y-6">
      {successMsg && (
        <div className="rounded-md bg-green-50 p-3 text-sm text-green-800 border border-green-200">
          {successMsg}
        </div>
      )}

      {error && (
        <div className="rounded-md bg-red-50 p-3 text-sm text-red-700 border border-red-200">
          {error}
        </div>
      )}

      {/* 1. Edit Full User Details */}
      <form onSubmit={handleSaveProfile} className="rounded-lg border border-gray-200 bg-white p-4 space-y-4">
        <div className="flex items-center justify-between">
          <h3 className="text-sm font-semibold text-gray-900 flex items-center gap-1.5">
            <UserCog className="h-4 w-4 text-blue-600" />
            Edit User Details, Number & Verification
          </h3>
          <button
            type="submit"
            disabled={isSavingProfile}
            className="inline-flex items-center gap-1.5 rounded-md bg-blue-600 px-3 py-1.5 text-xs font-semibold text-white hover:bg-blue-500 disabled:opacity-50"
          >
            <Save className="h-3.5 w-3.5" />
            {isSavingProfile ? 'Saving...' : 'Save User Details'}
          </button>
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
          <div>
            <label className="block text-xs font-medium text-gray-700 mb-1">Phone Number</label>
            <input
              type="tel"
              required
              value={phone}
              onChange={(e) => setPhone(e.target.value)}
              className="w-full rounded-md border border-gray-300 px-2.5 py-1.5 text-sm font-mono"
            />
          </div>
          <div>
            <label className="block text-xs font-medium text-gray-700 mb-1">First Name</label>
            <input
              type="text"
              value={firstName}
              onChange={(e) => setFirstName(e.target.value)}
              className="w-full rounded-md border border-gray-300 px-2.5 py-1.5 text-sm"
            />
          </div>
          <div>
            <label className="block text-xs font-medium text-gray-700 mb-1">Last Name</label>
            <input
              type="text"
              value={lastName}
              onChange={(e) => setLastName(e.target.value)}
              className="w-full rounded-md border border-gray-300 px-2.5 py-1.5 text-sm"
            />
          </div>
          <div>
            <label className="block text-xs font-medium text-gray-700 mb-1">Email</label>
            <input
              type="email"
              value={email}
              onChange={(e) => setEmail(e.target.value)}
              placeholder="Optional"
              className="w-full rounded-md border border-gray-300 px-2.5 py-1.5 text-sm"
            />
          </div>
          <div>
            <label className="block text-xs font-medium text-gray-700 mb-1">Gender</label>
            <select
              value={gender}
              onChange={(e) => setGender(e.target.value)}
              className="w-full rounded-md border border-gray-300 px-2.5 py-1.5 text-sm bg-white"
            >
              <option value="">Not specified</option>
              <option value="MALE">Male</option>
              <option value="FEMALE">Female</option>
              <option value="OTHER">Other</option>
            </select>
          </div>
          <div>
            <label className="block text-xs font-medium text-gray-700 mb-1">Aadhaar / ID Number</label>
            <input
              type="text"
              value={aadhaarNumber}
              onChange={(e) => setAadhaarNumber(e.target.value)}
              placeholder={user.aadhaarNumber || 'Enter new ID to update'}
              className="w-full rounded-md border border-gray-300 px-2.5 py-1.5 text-sm font-mono"
            />
          </div>
          <div>
            <label className="block text-xs font-medium text-gray-700 mb-1">
              Reset Password (Optional)
            </label>
            <input
              type="password"
              minLength={8}
              value={newPassword}
              onChange={(e) => setNewPassword(e.target.value)}
              placeholder="Leave blank to keep unchanged"
              className="w-full rounded-md border border-gray-300 px-2.5 py-1.5 text-sm"
            />
          </div>
          <div className="sm:col-span-2 flex flex-wrap items-center gap-4 pt-4">
            <label className="flex items-center gap-2 text-xs font-medium text-gray-700">
              <input
                type="checkbox"
                checked={mobileVerified}
                onChange={(e) => setMobileVerified(e.target.checked)}
                className="h-4 w-4 rounded border-gray-300 text-blue-600"
              />
              Mobile Verified
            </label>
            <label className="flex items-center gap-2 text-xs font-medium text-gray-700">
              <input
                type="checkbox"
                checked={emailVerified}
                onChange={(e) => setEmailVerified(e.target.checked)}
                className="h-4 w-4 rounded border-gray-300 text-blue-600"
              />
              Email Verified
            </label>
            <label className="flex items-center gap-2 text-xs font-medium text-gray-700">
              <input
                type="checkbox"
                checked={identityVerified}
                onChange={(e) => setIdentityVerified(e.target.checked)}
                className="h-4 w-4 rounded border-gray-300 text-blue-600"
              />
              Identity Verified
            </label>
          </div>
        </div>
      </form>

      {/* 2. Subscription / Trial Full Management */}
      <div className="rounded-lg border border-amber-200 bg-amber-50/70 p-4 space-y-4">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div>
            <h3 className="text-sm font-semibold text-gray-900 flex items-center gap-1.5">
              <Sparkles className="h-4 w-4 text-amber-600" />
              Free Trial & Subscription Controls
            </h3>
            <p className="text-xs text-gray-600 mt-0.5">
              Add days, set exact remaining days, pick an exact expiry date (IST), switch between Trial / Active / Expired, or reset claim locks.
            </p>
          </div>
          <div className="flex flex-wrap items-center gap-2">
            <button
              type="button"
              onClick={() => handleExtend(7, 'TRIALING', 'add')}
              disabled={isExtending}
              className="inline-flex items-center gap-1 rounded-md bg-white px-2.5 py-1.5 text-xs font-semibold text-gray-800 shadow-sm ring-1 ring-inset ring-gray-300 hover:bg-gray-50 disabled:opacity-50"
            >
              +7 Days
            </button>
            <button
              type="button"
              onClick={() => handleExtend(14, 'TRIALING', 'add')}
              disabled={isExtending}
              className="inline-flex items-center gap-1.5 rounded-md bg-amber-600 px-3 py-1.5 text-xs font-semibold text-white shadow-sm hover:bg-amber-500 disabled:opacity-50"
            >
              <CalendarPlus className="h-4 w-4" />
              +14 Days Trial
            </button>
            <button
              type="button"
              onClick={() => handleExtend(30, 'TRIALING', 'add')}
              disabled={isExtending}
              className="inline-flex items-center gap-1 rounded-md bg-white px-2.5 py-1.5 text-xs font-semibold text-gray-800 shadow-sm ring-1 ring-inset ring-gray-300 hover:bg-gray-50 disabled:opacity-50"
            >
              +30 Days
            </button>
            <button
              type="button"
              onClick={handleResetTrialClaim}
              disabled={isResettingClaim}
              className="inline-flex items-center gap-1 rounded-md bg-white px-2.5 py-1.5 text-xs font-medium text-gray-700 ring-1 ring-gray-300 hover:bg-gray-50 disabled:opacity-50"
            >
              <RotateCcw className="h-3.5 w-3.5" />
              {isResettingClaim ? 'Resetting...' : 'Reset Trial Claim Lock'}
            </button>
          </div>
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-5 gap-3 pt-1">
          <div>
            <label className="block text-xs font-medium text-gray-700 mb-1">Operation</label>
            <select
              value={subMode}
              onChange={(e) => setSubMode(e.target.value as 'add' | 'set_days' | 'set_end_date' | 'set_status')}
              className="block w-full rounded-md border border-gray-300 bg-white px-2.5 py-1.5 text-sm"
            >
              <option value="add">Add Days (+)</option>
              <option value="set_days">Set Remaining Days (=)</option>
              <option value="set_end_date">Set Exact End Date</option>
              <option value="set_status">Change Status Only</option>
            </select>
          </div>

          {subMode === 'set_end_date' ? (
            <div>
              <label className="block text-xs font-medium text-gray-700 mb-1">End Date (IST)</label>
              <input
                type="date"
                value={exactEndDate}
                onChange={(e) => setExactEndDate(e.target.value)}
                className="block w-full rounded-md border border-gray-300 bg-white px-2.5 py-1.5 text-sm"
              />
            </div>
          ) : subMode !== 'set_status' ? (
            <div>
              <label className="block text-xs font-medium text-gray-700 mb-1">
                {subMode === 'set_days' ? 'Total Remaining Days' : 'Days to Add'}
              </label>
              <input
                type="number"
                min={subMode === 'set_days' ? 0 : 1}
                max={3650}
                value={customDays}
                onChange={(e) => setCustomDays(e.target.value)}
                className="block w-full rounded-md border border-gray-300 bg-white px-2.5 py-1.5 text-sm"
              />
            </div>
          ) : (
            <div>
              <label className="block text-xs font-medium text-gray-700 mb-1">Days</label>
              <input
                disabled
                value="N/A"
                className="block w-full rounded-md border border-gray-200 bg-gray-100 px-2.5 py-1.5 text-sm text-gray-400"
              />
            </div>
          )}

          <div>
            <label className="block text-xs font-medium text-gray-700 mb-1">Set Status</label>
            <select
              value={targetType}
              onChange={(e) => setTargetType(e.target.value as 'TRIALING' | 'ACTIVE' | 'EXPIRED' | 'CANCELLED')}
              className="block w-full rounded-md border border-gray-300 bg-white px-2.5 py-1.5 text-sm"
            >
              <option value="TRIALING">Free Trial (TRIALING)</option>
              <option value="ACTIVE">Paid Plan (ACTIVE)</option>
              <option value="EXPIRED">Expire Immediately (EXPIRED)</option>
              <option value="CANCELLED">Cancel Access (CANCELLED)</option>
            </select>
          </div>

          <div>
            <label className="block text-xs font-medium text-gray-700 mb-1">Plan / Reason</label>
            <select
              value={selectedPlanId}
              onChange={(e) => setSelectedPlanId(e.target.value)}
              className="block w-full rounded-md border border-gray-300 bg-white px-2.5 py-1.5 text-sm mb-1"
            >
              <option value="">Default Active Plan</option>
              {plans.map((p) => (
                <option key={p.id} value={p.id}>
                  {p.name} (₹{p.monthlyPrice}/mo)
                </option>
              ))}
            </select>
            <input
              type="text"
              placeholder="Note / reason"
              value={reason}
              onChange={(e) => setReason(e.target.value)}
              className="block w-full rounded-md border border-gray-300 bg-white px-2.5 py-1.5 text-xs"
            />
          </div>

          <div className="flex items-end">
            <button
              type="button"
              onClick={() => handleExtend(parseInt(customDays, 10))}
              disabled={isExtending}
              className="w-full rounded-md bg-gray-900 px-3 py-2 text-sm font-semibold text-white shadow-sm hover:bg-gray-800 disabled:opacity-50"
            >
              {isExtending ? 'Applying...' : 'Apply Update'}
            </button>
          </div>
        </div>
      </div>

      {/* 3. Account Status / Danger Actions */}
      <div className="flex items-center justify-end gap-4">
        <button
          type="button"
          onClick={handleToggleStatus}
          disabled={isSubmitting || isDeleting || isExtending}
          className={`rounded-md px-3 py-2 text-sm font-semibold text-white shadow-sm disabled:opacity-50 ${
            isActive ? 'bg-amber-600 hover:bg-amber-500' : 'bg-green-600 hover:bg-green-500'
          }`}
        >
          {isSubmitting ? 'Processing...' : isActive ? 'Suspend User' : 'Activate User'}
        </button>

        <button
          type="button"
          onClick={handleDelete}
          disabled={isSubmitting || isDeleting || isExtending}
          className="rounded-md bg-red-600 px-3 py-2 text-sm font-semibold text-white shadow-sm hover:bg-red-500 disabled:opacity-50"
        >
          {isDeleting ? 'Deleting...' : 'Delete User'}
        </button>
      </div>
    </div>
  );
}
