import { render, screen, fireEvent, waitFor } from '@testing-library/react';
import { describe, it, expect, vi } from 'vitest';
import { VerificationLogsClientTable } from './client-table';
import { updateSmsOtpCostAction } from './actions';

vi.mock('next/navigation', () => ({
  useRouter: () => ({
    push: vi.fn(),
    refresh: vi.fn(),
  }),
  usePathname: () => '/admin/verification-logs',
  useSearchParams: () => new URLSearchParams(),
}));

vi.mock('./actions', () => ({
  updateSmsOtpCostAction: vi.fn().mockResolvedValue({ success: true, smsOtpCostInr: 2 }),
}));

describe('VerificationLogsClientTable rupee OTP cost', () => {
  it('shows dynamic rupee cost and updates it inline', async () => {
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

    fireEvent.click(screen.getByRole('button', { name: 'Edit SMS OTP rate' }));
    const input = screen.getByLabelText('SMS OTP cost per OTP') as HTMLInputElement;
    fireEvent.change(input, { target: { value: '2' } });
    fireEvent.click(screen.getByRole('button', { name: 'Save SMS OTP rate' }));

    await waitFor(() => {
      expect(updateSmsOtpCostAction).toHaveBeenCalledWith(2);
      expect(screen.getByTestId('total-sms-cost')).toHaveTextContent('₹178');
    });
  });
});
