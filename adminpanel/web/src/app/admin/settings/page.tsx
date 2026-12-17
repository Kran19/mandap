import { Metadata } from 'next';
import { fetchApi } from '@/lib/api/client';
import { getErrorMessage } from '@/lib/errors';
import { AppSettings, CurrentAdminUser } from '@/types';
import SettingsForm from './SettingsForm';

export const metadata: Metadata = {
  title: 'Settings | Admin Panel',
};

export default async function SettingsPage() {
  let user: CurrentAdminUser | null = null;
  let appSettings: AppSettings | null = null;
  let errorMsg: string | null = null;

  try {
    const [meRes, settingsRes] = await Promise.all([
      fetchApi<CurrentAdminUser>('/api/v1/admin/me'),
      fetchApi<AppSettings>('/api/v1/admin/settings').catch(() => null),
    ]);
    user = meRes;
    appSettings = settingsRes;
  } catch (error: unknown) {
    errorMsg = getErrorMessage(error, 'Failed to load settings.');
  }

  return (
    <div className="space-y-5">
      <div>
        <h1 className="text-2xl font-bold text-gray-900">Platform & Account Settings</h1>
        <p className="mt-1 text-sm text-gray-500">
          Configure global free trial duration, support email, and your administrator account credentials.
        </p>
      </div>

      {errorMsg ? (
        <div className="rounded-md bg-red-50 p-4">
          <p className="text-sm text-red-800">{errorMsg}</p>
        </div>
      ) : user ? (
        <SettingsForm user={user} initialAppSettings={appSettings} />
      ) : null}
    </div>
  );
}
