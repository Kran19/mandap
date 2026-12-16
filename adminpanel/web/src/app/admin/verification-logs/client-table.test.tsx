import { render, screen } from '@testing-library/react';
import { describe, it, expect, vi } from 'vitest';
import { VerificationLogsClientTable } from './client-table';

vi.mock('next/navigation', () => ({
  useRouter: () => ({
    push: vi.fn(),
    refresh: vi.fn(),
  }),
  usePathname: () => '/admin/verification-logs',
  useSearchParams: () => new URLSearchParams(),
}));

describe('VerificationLogsClientTable rupee OTP cost', () => {
  it('displays fixed ₹1 per OTP SMS cost without an edit option', () => {
    render(
      <VerificationLogsClientTable
        search=""
        initialData={{
          data: [],
          meta: { total: 131, page: 1, limit: 20 },
          stats: {
            totalAll: 131,
            totalSms: 89,
            totalEmail: 42,
            totalVerified: 72,
            totalPending: 50,
            totalFailed: 9,
            verificationRate: 55,
            smsOtpCostInr: 1,
            totalSmsCostInr: 89,
          },
        }}
      />,
    );

    expect(screen.getByTestId('total-sms-cost')).toHaveTextContent('₹89');
    expect(screen.getByText('89 × ₹1 / OTP')).toBeInTheDocument();
    expect(screen.queryByRole('button', { name: 'Edit SMS OTP rate' })).not.toBeInTheDocument();
    expect(screen.queryByLabelText('SMS OTP cost per OTP')).not.toBeInTheDocument();
  });
});
