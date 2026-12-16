import { render, screen, fireEvent } from '@testing-library/react';
import { describe, it, expect, vi } from 'vitest';
import SettingsForm from './SettingsForm';
import { CurrentAdminUser } from '@/types';

vi.mock('next/navigation', () => ({
  useRouter: () => ({
    refresh: vi.fn(),
  }),
}));

vi.mock('./actions', () => ({
  updateAdminProfile: vi.fn(),
  changeAdminPassword: vi.fn(),
  updateGlobalAppSettings: vi.fn(),
}));

describe('SettingsForm', () => {
  const user: CurrentAdminUser = {
    id: 'admin-1',
    email: 'admin@mandap.fake',
    firstName: 'Super',
    lastName: 'Admin',
    phone: '+919876543210',
    status: 'ACTIVE',
    roles: [
      {
        id: 'role-1',
        name: 'SUPER_ADMIN',
        description: 'Full access',
        isActive: true,
        createdAt: '',
        updatedAt: '',
        permissions: [],
      },
    ],
  };

  it('renders all settings cards cleanly and toggles password fields', () => {
    render(
      <SettingsForm
        user={user}
        initialAppSettings={{
          id: 'default',
          defaultFreeTrialDays: 15,
          supportEmail: 'support@mandapbuilder.com',
          trialBannerEnabled: true,
          trialBannerTitle: 'Free Trial Active',
        }}
      />,
    );

    expect(screen.getByText('Global Free Trial & App Settings')).toBeInTheDocument();
    expect(screen.getByText('Personal Information')).toBeInTheDocument();
    expect(screen.getByText('Security & Password')).toBeInTheDocument();
    expect(screen.getByText('Account & Role Information')).toBeInTheDocument();

    const currentPwd = screen.getByLabelText('Current Password') as HTMLInputElement;
    expect(currentPwd.type).toBe('password');
    fireEvent.click(screen.getByRole('button', { name: 'Show current password' }));
    expect(currentPwd.type).toBe('text');
  });
});
