'use client';

import { useCallback, useEffect, useRef, useState } from 'react';
import { useRouter } from 'next/navigation';
import { Clock, LogOut, ShieldCheck } from 'lucide-react';
import { PremiumModal } from '@/components/ui/PremiumModal';

export const ADMIN_IDLE_TIMEOUT_MS = 2 * 60 * 60 * 1000; // 2 hours
export const ADMIN_WARNING_BEFORE_LOGOUT_MS = 60 * 1000; // 60-second warning modal
const LAST_ACTIVE_STORAGE_KEY = 'mandap_admin_last_active';
const FORCE_LOGOUT_STORAGE_KEY = 'mandap_admin_force_logout';
const HEARTBEAT_MIN_INTERVAL_MS = 5 * 60 * 1000; // Slide server cookie at most every 5m

export default function AdminSessionTimeout({ enabled }: { enabled: boolean }) {
  const router = useRouter();
  const [showWarning, setShowWarning] = useState(false);
  const [secondsLeft, setSecondsLeft] = useState(60);
  const showWarningRef = useRef<boolean>(false);
  const lastActivityRef = useRef<number>(0);
  const lastHeartbeatRef = useRef<number>(0);
  const isLoggingOutRef = useRef<boolean>(false);
  const routerRef = useRef(router);

  useEffect(() => {
    showWarningRef.current = showWarning;
  }, [showWarning]);

  useEffect(() => {
    routerRef.current = router;
  }, [router]);

  const performAutoLogout = useCallback(
    async (reason: 'session_timeout' | 'manual' = 'session_timeout') => {
      if (isLoggingOutRef.current) return;
      isLoggingOutRef.current = true;
      showWarningRef.current = false;
      setShowWarning(false);

      try {
        localStorage.setItem(FORCE_LOGOUT_STORAGE_KEY, String(Date.now()));
      } catch {
        // Ignore storage restrictions
      }

      try {
        await fetch('/api/auth/logout', { method: 'POST' });
      } catch {
        // Still redirect to login even if backend logout fails
      } finally {
        const dest = reason === 'session_timeout' ? '/login?reason=session_timeout' : '/login';
        routerRef.current.replace(dest);
        routerRef.current.refresh();
      }
    },
    [],
  );

  const sendHeartbeat = useCallback(async () => {
    const now = Date.now();
    if (now - lastHeartbeatRef.current < HEARTBEAT_MIN_INTERVAL_MS) return;
    lastHeartbeatRef.current = now;
    try {
      const res = await fetch('/api/auth/heartbeat', { method: 'POST' });
      if (res.status === 401) {
        await performAutoLogout('session_timeout');
      }
    } catch {
      // Non-fatal network glitch
    }
  }, [performAutoLogout]);

  const recordActivity = useCallback(
    (forceHeartbeat = false) => {
      if (isLoggingOutRef.current) return;
      // Ignore accidental clicks/scrolls while the warning popup is open unless user clicks Stay Signed In
      if (showWarningRef.current && !forceHeartbeat) return;

      const now = Date.now();
      lastActivityRef.current = now;
      try {
        localStorage.setItem(LAST_ACTIVE_STORAGE_KEY, String(now));
      } catch {
        // Ignore storage errors
      }

      if (forceHeartbeat) {
        lastHeartbeatRef.current = 0;
      }
      void sendHeartbeat();
    },
    [sendHeartbeat],
  );

  const recordActivityRef = useRef(recordActivity);
  const performAutoLogoutRef = useRef(performAutoLogout);
  useEffect(() => {
    recordActivityRef.current = recordActivity;
    performAutoLogoutRef.current = performAutoLogout;
  }, [recordActivity, performAutoLogout]);

  useEffect(() => {
    if (!enabled) return;

    const now = Date.now();
    lastActivityRef.current = now;
    lastHeartbeatRef.current = now;
    try {
      localStorage.setItem(LAST_ACTIVE_STORAGE_KEY, String(now));
    } catch {
      // Ignore storage errors
    }

    const onUserActivity = () => recordActivityRef.current(false);
    const onVisibilityChange = () => {
      if (document.visibilityState === 'visible') {
        const elapsed = Date.now() - lastActivityRef.current;
        if (elapsed >= ADMIN_IDLE_TIMEOUT_MS) {
          void performAutoLogoutRef.current('session_timeout');
        }
      }
    };

    const onStorageSync = (event: StorageEvent) => {
      if (event.key === FORCE_LOGOUT_STORAGE_KEY && event.newValue) {
        isLoggingOutRef.current = true;
        showWarningRef.current = false;
        setShowWarning(false);
        routerRef.current.replace('/login?reason=session_timeout');
        routerRef.current.refresh();
      } else if (event.key === LAST_ACTIVE_STORAGE_KEY && event.newValue) {
        const synced = Number(event.newValue);
        if (Number.isFinite(synced) && synced > lastActivityRef.current) {
          lastActivityRef.current = synced;
          showWarningRef.current = false;
          setShowWarning(false);
        }
      }
    };

    const events: Array<keyof WindowEventMap> = [
      'mousedown',
      'keydown',
      'scroll',
      'touchstart',
    ];
    events.forEach((evt) => window.addEventListener(evt, onUserActivity, { passive: true }));
    document.addEventListener('visibilitychange', onVisibilityChange);
    window.addEventListener('storage', onStorageSync);

    const interval = window.setInterval(() => {
      if (isLoggingOutRef.current) return;

      let latest = lastActivityRef.current;
      try {
        const stored = Number(localStorage.getItem(LAST_ACTIVE_STORAGE_KEY));
        if (Number.isFinite(stored) && stored > latest) {
          latest = stored;
          lastActivityRef.current = stored;
        }
      } catch {
        // Ignore storage errors
      }

      const idleMs = Date.now() - latest;
      if (idleMs >= ADMIN_IDLE_TIMEOUT_MS) {
        void performAutoLogoutRef.current('session_timeout');
        return;
      }

      const remainingMs = ADMIN_IDLE_TIMEOUT_MS - idleMs;
      if (remainingMs <= ADMIN_WARNING_BEFORE_LOGOUT_MS) {
        if (!showWarningRef.current) {
          showWarningRef.current = true;
          setShowWarning(true);
        }
        setSecondsLeft(Math.max(1, Math.ceil(remainingMs / 1000)));
      } else if (showWarningRef.current) {
        showWarningRef.current = false;
        setShowWarning(false);
      }
    }, 1000);

    return () => {
      window.clearInterval(interval);
      events.forEach((evt) => window.removeEventListener(evt, onUserActivity));
      document.removeEventListener('visibilitychange', onVisibilityChange);
      window.removeEventListener('storage', onStorageSync);
    };
  }, [enabled]);

  const handleStaySignedIn = () => {
    showWarningRef.current = false;
    setShowWarning(false);
    recordActivity(true);
  };

  if (!enabled) return null;

  return (
    <PremiumModal
      open={showWarning}
      onClose={handleStaySignedIn}
      title="Session Expiring Soon"
      subtitle="Automatic 2-hour inactivity security lock"
      preventClose
      icon={
        <div className="flex h-10 w-10 items-center justify-center rounded-xl bg-amber-50 text-amber-600 ring-1 ring-amber-200/80">
          <Clock className="h-5 w-5" />
        </div>
      }
    >
      <div className="space-y-4">
        <p className="text-sm leading-relaxed text-slate-600">
          You have been inactive for nearly 2 hours. For your account security, you will be
          automatically signed out in{' '}
          <span className="font-semibold text-amber-700 tabular-nums">{secondsLeft}s</span>.
        </p>

        <div className="flex items-center justify-end gap-2.5 pt-3 border-t border-slate-100">
          <button
            type="button"
            onClick={() => void performAutoLogout('manual')}
            className="inline-flex items-center gap-1.5 rounded-xl bg-white px-4 py-2 text-sm font-medium text-slate-700 ring-1 ring-inset ring-slate-300 hover:bg-slate-50 transition-colors cursor-pointer"
          >
            <LogOut className="h-4 w-4 text-slate-500" />
            Sign out now
          </button>
          <button
            type="button"
            onClick={handleStaySignedIn}
            className="inline-flex items-center gap-1.5 rounded-xl bg-indigo-600 px-4 py-2 text-sm font-semibold text-white shadow-sm shadow-indigo-600/20 hover:bg-indigo-700 transition-colors cursor-pointer"
          >
            <ShieldCheck className="h-4 w-4" />
            Stay signed in
          </button>
        </div>
      </div>
    </PremiumModal>
  );
}
