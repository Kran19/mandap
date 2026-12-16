import { render, screen, fireEvent } from '@testing-library/react';
import { describe, it, expect, vi } from 'vitest';
import Sidebar from './Sidebar';
import { CurrentAdminUser } from '@/types';

vi.mock('next/navigation', () => ({
  usePathname: () => '/admin',
}));

describe('Sidebar', () => {
  const superAdmin: CurrentAdminUser = {
    id: '1',
    email: 'admin@mandap.fake',
    firstName: 'Super',
    lastName: 'Admin',
    status: 'ACTIVE',
    roles: [
      {
        id: 'role-1',
        name: 'SUPER_ADMIN',
        description: '',
        isActive: true,
        createdAt: '',
        updatedAt: '',
        permissions: [],
      },
    ],
  };

  it('shows only simple everyday links by default and toggles More Tools on demand', () => {
    render(<Sidebar user={superAdmin} open={false} setOpen={vi.fn()} />);

    expect(screen.getByRole('link', { name: 'Dashboard' })).toBeInTheDocument();
    expect(screen.getByRole('link', { name: 'Users' })).toBeInTheDocument();
    expect(screen.getByRole('link', { name: 'Plans & Pricing' })).toBeInTheDocument();
    expect(screen.getByRole('link', { name: 'Subscriptions' })).toBeInTheDocument();
    expect(screen.getByRole('link', { name: 'Payments' })).toBeInTheDocument();
    expect(screen.getByRole('link', { name: 'OTP Codes' })).toBeInTheDocument();
    expect(screen.getByRole('link', { name: 'Settings' })).toBeInTheDocument();

    // Advanced links stay hidden behind More Tools by default
    expect(screen.queryByRole('link', { name: 'Audit Logs' })).not.toBeInTheDocument();
    expect(screen.queryByRole('link', { name: 'Feature Flags' })).not.toBeInTheDocument();

    fireEvent.click(screen.getByRole('button', { name: 'More Tools' }));
    expect(screen.getByRole('link', { name: 'Audit Logs' })).toBeInTheDocument();
    expect(screen.getByRole('link', { name: 'Feature Flags' })).toBeInTheDocument();
  });
});
