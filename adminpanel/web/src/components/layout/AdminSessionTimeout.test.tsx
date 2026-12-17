import { render, screen, act, fireEvent } from '@testing-library/react';
import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import AdminSessionTimeout, {
  ADMIN_IDLE_TIMEOUT_MS,
  ADMIN_WARNING_BEFORE_LOGOUT_MS,
} from './AdminSessionTimeout';
import Header from './Header';
import { CurrentAdminUser } from '@/types';

const replaceMock = vi.fn();
const refreshMock = vi.fn();

vi.mock('next/navigation', () => ({
  useRouter: () => ({
    replace: replaceMock,
    push: vi.fn(),
    refresh: refreshMock,
  }),
}));

const mockUser: CurrentAdminUser = {
  id: 'admin-1',
  email: 'admin@mandap.fake',
  firstName: 'Super',
  lastName: 'Admin',
  phone: null,
  status: 'ACTIVE',
  roles: [],
};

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

  it('displays live 02:00:00 header timer counting down and resets on click', async () => {
    render(
      <AdminSessionTimeout enabled={true}>
        <Header user={mockUser} setSidebarOpen={vi.fn()} />
      </AdminSessionTimeout>,
    );

    const pill = screen.getByTestId('admin-session-timer');
    expect(pill).toHaveTextContent('02:00:00');

    await act(async () => {
      vi.advanceTimersByTime(5000);
    });
    expect(pill).toHaveTextContent('01:59:55');

    await act(async () => {
      fireEvent.click(pill);
    });
    expect(pill).toHaveTextContent('02:00:00');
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

  it('preserves remaining countdown across page refreshes and ignores passive mouse/key events', async () => {
    const startMs = Date.now() - 30 * 60 * 1000; // 30 minutes ago -> 01:30:00 left

    const { unmount } = render(
      <AdminSessionTimeout enabled={true} initialSessionStartMs={startMs}>
        <Header user={mockUser} setSidebarOpen={vi.fn()} />
      </AdminSessionTimeout>,
    );

    const pill = screen.getByTestId('admin-session-timer');
    expect(pill).toHaveTextContent('01:30:00');

    // Passive keydown (e.g., F5 / Ctrl+R) and mousemove must NOT reset timer to 02:00:00
    await act(async () => {
      fireEvent.keyDown(window, { key: 'F5' });
      fireEvent.mouseMove(window);
      vi.advanceTimersByTime(5000);
    });
    expect(pill).toHaveTextContent('01:29:55');

    // Unmount and remount to simulate full page refresh
    unmount();

    render(
      <AdminSessionTimeout enabled={true} initialSessionStartMs={startMs}>
        <Header user={mockUser} setSidebarOpen={vi.fn()} />
      </AdminSessionTimeout>,
    );

    const refreshedPill = screen.getByTestId('admin-session-timer');
    expect(refreshedPill).toHaveTextContent('01:29:55');

    // Explicit click still resets timer to 02:00:00
    await act(async () => {
      fireEvent.click(refreshedPill);
    });
    expect(refreshedPill).toHaveTextContent('02:00:00');
  });
});
