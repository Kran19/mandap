import { render, screen, act, fireEvent } from '@testing-library/react';
import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import AdminSessionTimeout, {
  ADMIN_IDLE_TIMEOUT_MS,
  ADMIN_WARNING_BEFORE_LOGOUT_MS,
} from './AdminSessionTimeout';

const replaceMock = vi.fn();
const refreshMock = vi.fn();

vi.mock('next/navigation', () => ({
  useRouter: () => ({
    replace: replaceMock,
    refresh: refreshMock,
  }),
}));

describe('AdminSessionTimeout', () => {
  beforeEach(() => {
    vi.useFakeTimers();
    localStorage.clear();
    replaceMock.mockClear();
    refreshMock.mockClear();
    vi.stubGlobal(
      'fetch',
      vi.fn().mockResolvedValue({ ok: true, status: 200, json: async () => ({ active: true }) }),
    );
  });

  afterEach(() => {
    vi.useRealTimers();
    vi.unstubAllGlobals();
  });

  it('shows centered warning before 2h timeout and logs out automatically at 2 hours', async () => {
    render(<AdminSessionTimeout enabled={true} />);

    // Advance just past 2h - 60s warning threshold
    await act(async () => {
      vi.advanceTimersByTime(ADMIN_IDLE_TIMEOUT_MS - ADMIN_WARNING_BEFORE_LOGOUT_MS + 1000);
    });

    expect(screen.getByText('Session Expiring Soon')).toBeInTheDocument();

    // Advance remaining 60 seconds to trigger automatic logout
    await act(async () => {
      vi.advanceTimersByTime(ADMIN_WARNING_BEFORE_LOGOUT_MS);
    });

    expect(fetch).toHaveBeenCalledWith('/api/auth/logout', { method: 'POST' });
    expect(replaceMock).toHaveBeenCalledWith('/login?reason=session_timeout');
  });

  it('resets idle countdown when Stay signed in is clicked', async () => {
    render(<AdminSessionTimeout enabled={true} />);

    await act(async () => {
      vi.advanceTimersByTime(ADMIN_IDLE_TIMEOUT_MS - ADMIN_WARNING_BEFORE_LOGOUT_MS + 1000);
    });

    expect(screen.getByText('Session Expiring Soon')).toBeInTheDocument();

    await act(async () => {
      fireEvent.click(screen.getByRole('button', { name: 'Stay signed in' }));
    });

    expect(screen.queryByText('Session Expiring Soon')).not.toBeInTheDocument();
    expect(fetch).toHaveBeenCalledWith('/api/auth/heartbeat', { method: 'POST' });
    expect(replaceMock).not.toHaveBeenCalled();
  });
});
