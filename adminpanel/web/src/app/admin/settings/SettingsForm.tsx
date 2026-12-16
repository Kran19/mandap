'use client';

import { useState } from 'react';
import { useRouter } from 'next/navigation';
import { AppSettings, CurrentAdminUser } from '@/types';
import {
  updateAdminProfile,
  changeAdminPassword,
  updateGlobalAppSettings,
} from './actions';
import { StatusBadge } from '@/components/ui/StatusBadge';
import {
  User as UserIcon,
  Mail,
  Phone,
  Lock,
  Eye,
  EyeOff,
  CheckCircle2,
  AlertCircle,
  Shield,
  Key,
  Save,
  Sparkles,
} from 'lucide-react';

interface SettingsFormProps {
  user: CurrentAdminUser;
  initialAppSettings?: AppSettings | null;
}

export default function SettingsForm({ user, initialAppSettings }: SettingsFormProps) {
  const router = useRouter();

  // Global Platform Settings
  const [defaultFreeTrialDays, setDefaultFreeTrialDays] = useState(
    String(initialAppSettings?.defaultFreeTrialDays ?? 15),
  );
  const [supportEmail, setSupportEmail] = useState(
    initialAppSettings?.supportEmail || 'support@mandapbuilder.com',
  );
  const [trialBannerEnabled, setTrialBannerEnabled] = useState(
    initialAppSettings?.trialBannerEnabled ?? true,
  );
  const [trialBannerTitle, setTrialBannerTitle] = useState(
    initialAppSettings?.trialBannerTitle || 'Free Trial Active',
  );
  const [smsOtpCostInr, setSmsOtpCostInr] = useState(
    String(initialAppSettings?.smsOtpCostInr ?? 1),
  );
  const [isAppSaving, setIsAppSaving] = useState(false);
  const [appSuccess, setAppSuccess] = useState<string | null>(null);
  const [appError, setAppError] = useState<string | null>(null);

  // Profile Form State
  const [firstName, setFirstName] = useState(user.firstName || '');
  const [lastName, setLastName] = useState(user.lastName || '');
  const [email, setEmail] = useState(user.email || '');
  const [phone, setPhone] = useState(user.phone || '');
  const [isProfileSaving, setIsProfileSaving] = useState(false);
  const [profileSuccess, setProfileSuccess] = useState<string | null>(null);
  const [profileError, setProfileError] = useState<string | null>(null);

  // Password Form State
  const [currentPassword, setCurrentPassword] = useState('');
  const [newPassword, setNewPassword] = useState('');
  const [confirmPassword, setConfirmPassword] = useState('');
  const [showCurrentPassword, setShowCurrentPassword] = useState(false);
  const [showNewPassword, setShowNewPassword] = useState(false);
  const [isPasswordSaving, setIsPasswordSaving] = useState(false);
  const [passwordSuccess, setPasswordSuccess] = useState<string | null>(null);
  const [passwordError, setPasswordError] = useState<string | null>(null);

  const handleGlobalSettingsSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    const parsedDays = parseInt(defaultFreeTrialDays, 10);
    if (!Number.isFinite(parsedDays) || parsedDays < 1 || parsedDays > 3650) {
      setAppError('Default free trial days must be between 1 and 3650.');
      return;
    }

    const parsedOtpCost = Number.parseFloat(smsOtpCostInr);
    if (!Number.isFinite(parsedOtpCost) || parsedOtpCost < 0 || parsedOtpCost > 1000) {
      setAppError('SMS OTP cost must be between ₹0 and ₹1000.');
      return;
    }

    setIsAppSaving(true);
    setAppSuccess(null);
    setAppError(null);
    try {
      const res = await updateGlobalAppSettings({
        defaultFreeTrialDays: parsedDays,
        supportEmail,
        trialBannerEnabled,
        trialBannerTitle,
        smsOtpCostInr: Math.round(parsedOtpCost * 100) / 100,
      });
      if (res?.error) {
        setAppError(res.error);
      } else {
        setAppSuccess(
          `Global settings saved! New & unsubscribed trial users now use ${parsedDays} trial days.`,
        );
        router.refresh();
      }
    } catch (err: any) {
      setAppError(err.message || 'Failed to save global settings.');
    } finally {
      setIsAppSaving(false);
    }
  };

  const handleProfileSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setIsProfileSaving(true);
    setProfileSuccess(null);
    setProfileError(null);

    try {
      const res = await updateAdminProfile({
        firstName,
        lastName,
        email,
        phone,
      });

      if (res?.error) {
        setProfileError(res.error);
      } else {
        setProfileSuccess('Profile updated successfully.');
        router.refresh();
      }
    } catch (err: any) {
      setProfileError(err.message || 'An unexpected error occurred while updating profile.');
    } finally {
      setIsProfileSaving(false);
    }
  };

  const handlePasswordSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setPasswordSuccess(null);
    setPasswordError(null);

    if (!currentPassword) {
      setPasswordError('Current password is required.');
      return;
    }

    if (newPassword.length < 8) {
      setPasswordError('New password must be at least 8 characters long.');
      return;
    }

    if (newPassword !== confirmPassword) {
      setPasswordError('New password and confirmation do not match.');
      return;
    }

    setIsPasswordSaving(true);

    try {
      const res = await changeAdminPassword({
        currentPassword,
        newPassword,
      });

      if (res?.error) {
        setPasswordError(res.error);
      } else {
        setPasswordSuccess(res.message || 'Password updated successfully.');
        setCurrentPassword('');
        setNewPassword('');
        setConfirmPassword('');
      }
    } catch (err: any) {
      setPasswordError(err.message || 'An unexpected error occurred while updating password.');
    } finally {
      setIsPasswordSaving(false);
    }
  };

  return (
    <div className="grid grid-cols-1 lg:grid-cols-2 gap-5 items-start">
      {/* 1. Global App & Trial Configuration Card */}
      <div className="bg-white rounded-xl shadow-sm ring-1 ring-amber-200 overflow-hidden">
        <div className="border-b border-amber-100 px-5 py-3.5 bg-amber-50/70 flex items-center gap-3">
          <div className="p-1.5 bg-amber-100 text-amber-700 rounded-lg">
            <Sparkles className="w-4 h-4" />
          </div>
          <div>
            <h2 className="text-sm font-semibold text-gray-900">Global Free Trial & App Settings</h2>
            <p className="text-xs text-gray-600">
              Default trial days, trial pop-up, and support email synced to the app.
            </p>
          </div>
        </div>

        <form onSubmit={handleGlobalSettingsSubmit} className="p-5 space-y-4">
          {appSuccess && (
            <div className="flex items-center gap-2 rounded-lg bg-green-50 p-2.5 text-xs text-green-700 border border-green-200">
              <CheckCircle2 className="w-4 h-4 flex-shrink-0" />
              <span>{appSuccess}</span>
            </div>
          )}
          {appError && (
            <div className="flex items-center gap-2 rounded-lg bg-red-50 p-2.5 text-xs text-red-700 border border-red-200">
              <AlertCircle className="w-4 h-4 flex-shrink-0" />
              <span>{appError}</span>
            </div>
          )}

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3.5">
            <div>
              <label htmlFor="defaultFreeTrialDays" className="block text-xs font-medium text-gray-700 mb-1">
                Default Trial Duration (Days)
              </label>
              <input
                id="defaultFreeTrialDays"
                type="number"
                min={1}
                max={3650}
                required
                value={defaultFreeTrialDays}
                onChange={(e) => setDefaultFreeTrialDays(e.target.value)}
                className="w-full rounded-md border border-gray-300 px-3 py-1.5 text-sm text-gray-900"
              />
            </div>

            <div>
              <label htmlFor="supportEmail" className="block text-xs font-medium text-gray-700 mb-1">
                Support Email
              </label>
              <input
                id="supportEmail"
                type="email"
                required
                value={supportEmail}
                onChange={(e) => setSupportEmail(e.target.value)}
                className="w-full rounded-md border border-gray-300 px-3 py-1.5 text-sm text-gray-900"
              />
            </div>

            <div>
              <label htmlFor="trialBannerTitle" className="block text-xs font-medium text-gray-700 mb-1">
                Trial Pop-up Title
              </label>
              <input
                id="trialBannerTitle"
                type="text"
                value={trialBannerTitle}
                onChange={(e) => setTrialBannerTitle(e.target.value)}
                className="w-full rounded-md border border-gray-300 px-3 py-1.5 text-sm text-gray-900"
              />
            </div>

            <div>
              <label htmlFor="smsOtpCostInr" className="block text-xs font-medium text-gray-700 mb-1">
                SMS Cost per OTP (₹)
              </label>
              <input
                id="smsOtpCostInr"
                type="number"
                step="0.01"
                min={0}
                max={1000}
                required
                value={smsOtpCostInr}
                onChange={(e) => setSmsOtpCostInr(e.target.value)}
                className="w-full rounded-md border border-gray-300 px-3 py-1.5 text-sm text-gray-900"
              />
            </div>

            <div className="sm:col-span-2 pt-0.5">
              <label className="flex items-center gap-2 text-xs font-medium text-gray-700 cursor-pointer">
                <input
                  type="checkbox"
                  checked={trialBannerEnabled}
                  onChange={(e) => setTrialBannerEnabled(e.target.checked)}
                  className="h-4 w-4 rounded border-gray-300 text-amber-600"
                />
                Show Trial Pop-up &amp; Banner in App
              </label>
            </div>
          </div>

          <div className="flex items-center justify-between gap-3 pt-1">
            <p className="text-[11px] text-gray-500">
              Applies immediately across API &amp; mobile app.
            </p>
            <button
              type="submit"
              disabled={isAppSaving}
              className="inline-flex shrink-0 items-center gap-1.5 rounded-lg bg-amber-600 px-3.5 py-2 text-xs font-semibold text-white shadow-sm hover:bg-amber-500 disabled:opacity-50"
            >
              <Save className="w-3.5 h-3.5" />
              {isAppSaving ? 'Saving...' : 'Save App Settings'}
            </button>
          </div>
        </form>
      </div>

      {/* 2. Profile Information Card */}
      <div className="bg-white rounded-xl shadow-sm ring-1 ring-gray-900/5 overflow-hidden">
        <div className="border-b border-gray-100 px-5 py-3.5 bg-gray-50/50 flex items-center gap-3">
          <div className="p-1.5 bg-blue-50 text-blue-600 rounded-lg">
            <UserIcon className="w-4 h-4" />
          </div>
          <div>
            <h2 className="text-sm font-semibold text-gray-900">Personal Information</h2>
            <p className="text-xs text-gray-500">Update your contact details, email address, and name.</p>
          </div>
        </div>

        <form onSubmit={handleProfileSubmit} className="p-5 space-y-4">
          {profileSuccess && (
            <div className="flex items-center gap-2 rounded-lg bg-green-50 p-2.5 text-xs text-green-700 border border-green-200">
              <CheckCircle2 className="w-4 h-4 flex-shrink-0" />
              <span>{profileSuccess}</span>
            </div>
          )}

          {profileError && (
            <div className="flex items-center gap-2 rounded-lg bg-red-50 p-2.5 text-xs text-red-700 border border-red-200">
              <AlertCircle className="w-4 h-4 flex-shrink-0" />
              <span>{profileError}</span>
            </div>
          )}

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3.5">
            <div>
              <label htmlFor="firstName" className="block text-xs font-medium text-gray-700 mb-1">
                First Name
              </label>
              <input
                id="firstName"
                type="text"
                value={firstName}
                onChange={(e) => setFirstName(e.target.value)}
                placeholder="Enter first name"
                className="w-full rounded-md border border-gray-300 px-3 py-1.5 text-sm text-gray-900"
              />
            </div>

            <div>
              <label htmlFor="lastName" className="block text-xs font-medium text-gray-700 mb-1">
                Last Name
              </label>
              <input
                id="lastName"
                type="text"
                value={lastName}
                onChange={(e) => setLastName(e.target.value)}
                placeholder="Enter last name"
                className="w-full rounded-md border border-gray-300 px-3 py-1.5 text-sm text-gray-900"
              />
            </div>

            <div>
              <label htmlFor="email" className="block text-xs font-medium text-gray-700 mb-1">
                Email Address
              </label>
              <div className="relative">
                <div className="pointer-events-none absolute inset-y-0 left-0 flex items-center pl-3">
                  <Mail className="h-4 w-4 text-gray-400" />
                </div>
                <input
                  id="email"
                  type="email"
                  required
                  value={email}
                  onChange={(e) => setEmail(e.target.value)}
                  className="w-full rounded-md border border-gray-300 pl-9 px-3 py-1.5 text-sm text-gray-900"
                />
              </div>
            </div>

            <div>
              <label htmlFor="phone" className="block text-xs font-medium text-gray-700 mb-1">
                Phone Number
              </label>
              <div className="relative">
                <div className="pointer-events-none absolute inset-y-0 left-0 flex items-center pl-3">
                  <Phone className="h-4 w-4 text-gray-400" />
                </div>
                <input
                  id="phone"
                  type="tel"
                  value={phone}
                  onChange={(e) => setPhone(e.target.value)}
                  placeholder="+91 9876543210"
                  className="w-full rounded-md border border-gray-300 pl-9 px-3 py-1.5 text-sm text-gray-900"
                />
              </div>
            </div>
          </div>

          <div className="flex justify-end pt-1">
            <button
              type="submit"
              disabled={isProfileSaving}
              className="inline-flex items-center gap-1.5 rounded-lg bg-blue-600 px-3.5 py-2 text-xs font-semibold text-white shadow-sm hover:bg-blue-500 disabled:opacity-50"
            >
              <Save className="w-3.5 h-3.5" />
              {isProfileSaving ? 'Saving...' : 'Save Profile Changes'}
            </button>
          </div>
        </form>
      </div>

      {/* 3. Password & Security Card */}
      <div className="bg-white rounded-xl shadow-sm ring-1 ring-gray-900/5 overflow-hidden">
        <div className="border-b border-gray-100 px-5 py-3.5 bg-gray-50/50 flex items-center gap-3">
          <div className="p-1.5 bg-amber-50 text-amber-600 rounded-lg">
            <Lock className="w-4 h-4" />
          </div>
          <div>
            <h2 className="text-sm font-semibold text-gray-900">Security & Password</h2>
            <p className="text-xs text-gray-500">Minimum 8 characters required for admin password.</p>
          </div>
        </div>

        <form onSubmit={handlePasswordSubmit} className="p-5 space-y-4">
          {passwordSuccess && (
            <div className="flex items-center gap-2 rounded-lg bg-green-50 p-2.5 text-xs text-green-700 border border-green-200">
              <CheckCircle2 className="w-4 h-4 flex-shrink-0" />
              <span>{passwordSuccess}</span>
            </div>
          )}

          {passwordError && (
            <div className="flex items-center gap-2 rounded-lg bg-red-50 p-2.5 text-xs text-red-700 border border-red-200">
              <AlertCircle className="w-4 h-4 flex-shrink-0" />
              <span>{passwordError}</span>
            </div>
          )}

          <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
            <div>
              <label htmlFor="currentPassword" className="block text-xs font-medium text-gray-700 mb-1">
                Current Password
              </label>
              <div className="relative">
                <input
                  id="currentPassword"
                  type={showCurrentPassword ? 'text' : 'password'}
                  required
                  value={currentPassword}
                  onChange={(e) => setCurrentPassword(e.target.value)}
                  className="w-full rounded-md border border-gray-300 pr-9 px-3 py-1.5 text-sm text-gray-900"
                />
                <button
                  type="button"
                  aria-label={showCurrentPassword ? 'Hide current password' : 'Show current password'}
                  onClick={() => setShowCurrentPassword(!showCurrentPassword)}
                  className="absolute inset-y-0 right-0 pr-2.5 flex items-center text-gray-400 hover:text-gray-600"
                >
                  {showCurrentPassword ? <EyeOff className="w-4 h-4" /> : <Eye className="w-4 h-4" />}
                </button>
              </div>
            </div>

            <div>
              <label htmlFor="newPassword" className="block text-xs font-medium text-gray-700 mb-1">
                New Password
              </label>
              <div className="relative">
                <input
                  id="newPassword"
                  type={showNewPassword ? 'text' : 'password'}
                  required
                  value={newPassword}
                  onChange={(e) => setNewPassword(e.target.value)}
                  className="w-full rounded-md border border-gray-300 pr-9 px-3 py-1.5 text-sm text-gray-900"
                />
                <button
                  type="button"
                  aria-label={showNewPassword ? 'Hide new password' : 'Show new password'}
                  onClick={() => setShowNewPassword(!showNewPassword)}
                  className="absolute inset-y-0 right-0 pr-2.5 flex items-center text-gray-400 hover:text-gray-600"
                >
                  {showNewPassword ? <EyeOff className="w-4 h-4" /> : <Eye className="w-4 h-4" />}
                </button>
              </div>
            </div>

            <div>
              <label htmlFor="confirmPassword" className="block text-xs font-medium text-gray-700 mb-1">
                Confirm New Password
              </label>
              <input
                id="confirmPassword"
                type={showNewPassword ? 'text' : 'password'}
                required
                value={confirmPassword}
                onChange={(e) => setConfirmPassword(e.target.value)}
                className="w-full rounded-md border border-gray-300 px-3 py-1.5 text-sm text-gray-900"
              />
            </div>
          </div>

          <div className="flex justify-end pt-1">
            <button
              type="submit"
              disabled={isPasswordSaving}
              className="inline-flex items-center gap-1.5 rounded-lg bg-gray-900 px-3.5 py-2 text-xs font-semibold text-white shadow-sm hover:bg-gray-800 disabled:opacity-50"
            >
              <Key className="w-3.5 h-3.5" />
              {isPasswordSaving ? 'Updating...' : 'Update Password'}
            </button>
          </div>
        </form>
      </div>

      {/* 4. Role & Account Overview Card */}
      <div className="bg-white rounded-xl shadow-sm ring-1 ring-gray-900/5 overflow-hidden">
        <div className="border-b border-gray-100 px-5 py-3.5 bg-gray-50/50 flex items-center gap-3">
          <div className="p-1.5 bg-purple-50 text-purple-600 rounded-lg">
            <Shield className="w-4 h-4" />
          </div>
          <div>
            <h2 className="text-sm font-semibold text-gray-900">Account & Role Information</h2>
            <p className="text-xs text-gray-500">System details for your administrator account.</p>
          </div>
        </div>

        <div className="p-5">
          <dl className="grid grid-cols-1 sm:grid-cols-3 gap-4">
            <div>
              <dt className="text-xs font-medium text-gray-500 uppercase tracking-wider">Account Status</dt>
              <dd className="mt-1.5">
                <StatusBadge status={user.status} />
              </dd>
            </div>
            <div>
              <dt className="text-xs font-medium text-gray-500 uppercase tracking-wider">Admin Roles</dt>
              <dd className="mt-1.5 flex flex-wrap gap-1.5">
                {user.roles && user.roles.length > 0 ? (
                  user.roles.map((role) => (
                    <span
                      key={role.id}
                      className="inline-flex items-center rounded-md bg-purple-50 px-2.5 py-1 text-xs font-medium text-purple-700 ring-1 ring-inset ring-purple-700/10"
                    >
                      {role.name}
                    </span>
                  ))
                ) : (
                  <span className="text-sm text-gray-500">Standard Administrator</span>
                )}
              </dd>
            </div>
            <div>
              <dt className="text-xs font-medium text-gray-500 uppercase tracking-wider">Admin ID</dt>
              <dd className="mt-1.5 text-xs font-mono text-gray-700 break-all">{user.id}</dd>
            </div>
          </dl>
        </div>
      </div>
    </div>
  );
}
