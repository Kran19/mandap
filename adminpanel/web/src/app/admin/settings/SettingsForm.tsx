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

    setIsAppSaving(true);
    setAppSuccess(null);
    setAppError(null);
    try {
      const res = await updateGlobalAppSettings({
        defaultFreeTrialDays: parsedDays,
        supportEmail,
        trialBannerEnabled,
        trialBannerTitle,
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
    <div className="space-y-8 max-w-4xl">
      {/* 0. Global App & Trial Configuration Card */}
      <div className="bg-white rounded-xl shadow-sm ring-1 ring-amber-200 overflow-hidden">
        <div className="border-b border-amber-100 px-6 py-4 bg-amber-50/70 flex items-center gap-3">
          <div className="p-2 bg-amber-100 text-amber-700 rounded-lg">
            <Sparkles className="w-5 h-5" />
          </div>
          <div>
            <h2 className="text-base font-semibold text-gray-900">Global Free Trial & App Settings</h2>
            <p className="text-xs text-gray-600">
              Control default trial days, trial banner display, and support email synced to the Mandap Builder app.
            </p>
          </div>
        </div>

        <form onSubmit={handleGlobalSettingsSubmit} className="p-6 space-y-5">
          {appSuccess && (
            <div className="flex items-center gap-2 rounded-lg bg-green-50 p-3 text-sm text-green-700 border border-green-200">
              <CheckCircle2 className="w-4 h-4 flex-shrink-0" />
              <span>{appSuccess}</span>
            </div>
          )}
          {appError && (
            <div className="flex items-center gap-2 rounded-lg bg-red-50 p-3 text-sm text-red-700 border border-red-200">
              <AlertCircle className="w-4 h-4 flex-shrink-0" />
              <span>{appError}</span>
            </div>
          )}

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
            <div>
              <label htmlFor="defaultFreeTrialDays" className="block text-sm font-medium text-gray-700 mb-1">
                Default Free Trial Duration (Days)
              </label>
              <input
                id="defaultFreeTrialDays"
                type="number"
                min={1}
                max={3650}
                required
                value={defaultFreeTrialDays}
                onChange={(e) => setDefaultFreeTrialDays(e.target.value)}
                className="w-full rounded-md border border-gray-300 px-3 py-2 text-sm text-gray-900"
              />
              <p className="mt-1 text-xs text-gray-500">
                Applies immediately to complimentary trials across API and mobile app.
              </p>
            </div>

            <div>
              <label htmlFor="supportEmail" className="block text-sm font-medium text-gray-700 mb-1">
                Support Email
              </label>
              <input
                id="supportEmail"
                type="email"
                required
                value={supportEmail}
                onChange={(e) => setSupportEmail(e.target.value)}
                className="w-full rounded-md border border-gray-300 px-3 py-2 text-sm text-gray-900"
              />
            </div>

            <div>
              <label htmlFor="trialBannerTitle" className="block text-sm font-medium text-gray-700 mb-1">
                Trial Pop-up Title
              </label>
              <input
                id="trialBannerTitle"
                type="text"
                value={trialBannerTitle}
                onChange={(e) => setTrialBannerTitle(e.target.value)}
                className="w-full rounded-md border border-gray-300 px-3 py-2 text-sm text-gray-900"
              />
            </div>

            <div className="flex items-center pt-5">
              <label className="flex items-center gap-2 text-sm font-medium text-gray-700">
                <input
                  type="checkbox"
                  checked={trialBannerEnabled}
                  onChange={(e) => setTrialBannerEnabled(e.target.checked)}
                  className="h-4 w-4 rounded border-gray-300 text-amber-600"
                />
                Enable Trial Countdown Pop-up & Banner in App
              </label>
            </div>
          </div>

          <div className="flex justify-end pt-2">
            <button
              type="submit"
              disabled={isAppSaving}
              className="inline-flex items-center gap-2 rounded-lg bg-amber-600 px-4 py-2.5 text-sm font-semibold text-white shadow-sm hover:bg-amber-500 disabled:opacity-50"
            >
              <Save className="w-4 h-4" />
              {isAppSaving ? 'Saving App Settings...' : 'Save Global App Settings'}
            </button>
          </div>
        </form>
      </div>

      {/* 1. Profile Information Card */}
      <div className="bg-white rounded-xl shadow-sm ring-1 ring-gray-900/5 overflow-hidden">
        <div className="border-b border-gray-100 px-6 py-4 bg-gray-50/50 flex items-center justify-between">
          <div className="flex items-center gap-3">
            <div className="p-2 bg-blue-50 text-blue-600 rounded-lg">
              <UserIcon className="w-5 h-5" />
            </div>
            <div>
              <h2 className="text-base font-semibold text-gray-900">Personal Information</h2>
              <p className="text-xs text-gray-500">Update your contact details, email address, and personal name.</p>
            </div>
          </div>
        </div>

        <form onSubmit={handleProfileSubmit} className="p-6 space-y-5">
          {profileSuccess && (
            <div className="flex items-center gap-2 rounded-lg bg-green-50 p-3 text-sm text-green-700 border border-green-200">
              <CheckCircle2 className="w-4 h-4 flex-shrink-0" />
              <span>{profileSuccess}</span>
            </div>
          )}

          {profileError && (
            <div className="flex items-center gap-2 rounded-lg bg-red-50 p-3 text-sm text-red-700 border border-red-200">
              <AlertCircle className="w-4 h-4 flex-shrink-0" />
              <span>{profileError}</span>
            </div>
          )}

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
            <div>
              <label htmlFor="firstName" className="block text-sm font-medium text-gray-700 mb-1">
                First Name
              </label>
              <input
                id="firstName"
                type="text"
                value={firstName}
                onChange={(e) => setFirstName(e.target.value)}
                placeholder="Enter first name"
                className="w-full rounded-md border border-gray-300 px-3 py-2 text-sm text-gray-900"
              />
            </div>

            <div>
              <label htmlFor="lastName" className="block text-sm font-medium text-gray-700 mb-1">
                Last Name
              </label>
              <input
                id="lastName"
                type="text"
                value={lastName}
                onChange={(e) => setLastName(e.target.value)}
                placeholder="Enter last name"
                className="w-full rounded-md border border-gray-300 px-3 py-2 text-sm text-gray-900"
              />
            </div>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
            <div>
              <label htmlFor="email" className="block text-sm font-medium text-gray-700 mb-1">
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
                  className="w-full rounded-md border border-gray-300 pl-10 px-3 py-2 text-sm text-gray-900"
                />
              </div>
            </div>

            <div>
              <label htmlFor="phone" className="block text-sm font-medium text-gray-700 mb-1">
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
                  className="w-full rounded-md border border-gray-300 pl-10 px-3 py-2 text-sm text-gray-900"
                />
              </div>
            </div>
          </div>

          <div className="flex justify-end pt-2">
            <button
              type="submit"
              disabled={isProfileSaving}
              className="inline-flex items-center gap-2 rounded-lg bg-blue-600 px-4 py-2.5 text-sm font-semibold text-white shadow-sm hover:bg-blue-500 disabled:opacity-50"
            >
              <Save className="w-4 h-4" />
              {isProfileSaving ? 'Saving Changes...' : 'Save Profile Changes'}
            </button>
          </div>
        </form>
      </div>

      {/* 2. Password & Security Card */}
      <div className="bg-white rounded-xl shadow-sm ring-1 ring-gray-900/5 overflow-hidden">
        <div className="border-b border-gray-100 px-6 py-4 bg-gray-50/50 flex items-center gap-3">
          <div className="p-2 bg-amber-50 text-amber-600 rounded-lg">
            <Lock className="w-5 h-5" />
          </div>
          <div>
            <h2 className="text-base font-semibold text-gray-900">Security & Password</h2>
            <p className="text-xs text-gray-500">Ensure your account uses a secure password with at least 8 characters.</p>
          </div>
        </div>

        <form onSubmit={handlePasswordSubmit} className="p-6 space-y-5">
          {passwordSuccess && (
            <div className="flex items-center gap-2 rounded-lg bg-green-50 p-3 text-sm text-green-700 border border-green-200">
              <CheckCircle2 className="w-4 h-4 flex-shrink-0" />
              <span>{passwordSuccess}</span>
            </div>
          )}

          {passwordError && (
            <div className="flex items-center gap-2 rounded-lg bg-red-50 p-3 text-sm text-red-700 border border-red-200">
              <AlertCircle className="w-4 h-4 flex-shrink-0" />
              <span>{passwordError}</span>
            </div>
          )}

          <div>
            <label htmlFor="currentPassword" className="block text-sm font-medium text-gray-700 mb-1">
              Current Password
            </label>
            <div className="relative max-w-md">
              <input
                id="currentPassword"
                type={showCurrentPassword ? 'text' : 'password'}
                required
                value={currentPassword}
                onChange={(e) => setCurrentPassword(e.target.value)}
                className="w-full rounded-md border border-gray-300 pr-10 px-3 py-2 text-sm text-gray-900"
              />
              <button
                type="button"
                onClick={() => setShowCurrentPassword(!showCurrentPassword)}
                className="absolute inset-y-0 right-0 pr-3 flex items-center text-gray-400"
              >
                {showCurrentPassword ? <EyeOff className="w-4 h-4" /> : <Eye className="w-4 h-4" />}
              </button>
            </div>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4 max-w-2xl">
            <div>
              <label htmlFor="newPassword" className="block text-sm font-medium text-gray-700 mb-1">
                New Password
              </label>
              <div className="relative">
                <input
                  id="newPassword"
                  type={showNewPassword ? 'text' : 'password'}
                  required
                  value={newPassword}
                  onChange={(e) => setNewPassword(e.target.value)}
                  className="w-full rounded-md border border-gray-300 pr-10 px-3 py-2 text-sm text-gray-900"
                />
                <button
                  type="button"
                  onClick={() => setShowNewPassword(!showNewPassword)}
                  className="absolute inset-y-0 right-0 pr-3 flex items-center text-gray-400"
                >
                  {showNewPassword ? <EyeOff className="w-4 h-4" /> : <Eye className="w-4 h-4" />}
                </button>
              </div>
            </div>

            <div>
              <label htmlFor="confirmPassword" className="block text-sm font-medium text-gray-700 mb-1">
                Confirm New Password
              </label>
              <input
                id="confirmPassword"
                type={showNewPassword ? 'text' : 'password'}
                required
                value={confirmPassword}
                onChange={(e) => setConfirmPassword(e.target.value)}
                className="w-full rounded-md border border-gray-300 px-3 py-2 text-sm text-gray-900"
              />
            </div>
          </div>

          <div className="flex justify-end pt-2">
            <button
              type="submit"
              disabled={isPasswordSaving}
              className="inline-flex items-center gap-2 rounded-lg bg-gray-900 px-4 py-2.5 text-sm font-semibold text-white shadow-sm hover:bg-gray-800 disabled:opacity-50"
            >
              <Key className="w-4 h-4" />
              {isPasswordSaving ? 'Updating Password...' : 'Update Password'}
            </button>
          </div>
        </form>
      </div>

      {/* 3. Role & Account Overview Card */}
      <div className="bg-white rounded-xl shadow-sm ring-1 ring-gray-900/5 overflow-hidden">
        <div className="border-b border-gray-100 px-6 py-4 bg-gray-50/50 flex items-center gap-3">
          <div className="p-2 bg-purple-50 text-purple-600 rounded-lg">
            <Shield className="w-5 h-5" />
          </div>
          <div>
            <h2 className="text-base font-semibold text-gray-900">Account & Role Information</h2>
            <p className="text-xs text-gray-500">System details associated with your administrator privileges.</p>
          </div>
        </div>

        <div className="p-6">
          <dl className="grid grid-cols-1 sm:grid-cols-3 gap-6">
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
