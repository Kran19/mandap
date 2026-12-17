'use client';

import React, { createContext, useCallback, useContext, useEffect, useMemo, useRef, useState, useSyncExternalStore } from 'react';
import { useRouter } from 'next/navigation';
import { Clock, LogOut, ShieldCheck } from 'lucide-react';
import { PremiumModal } from '@/components/ui/PremiumModal';

export const ADMIN_IDLE_TIMEOUT_MS = 2 * 60 * 60 * 1000; // 2 hours
export const ADMIN_IDLE_TIMEOUT_SECONDS = 2 * 60 * 60; // 7200s
export const ADMIN_WARNING_BEFORE_LOGOUT_MS = 60 * 1000; // 60-second warning modal
const LAST_ACTIVE_STORAGE_KEY = 'mandap_admin_last_active';
const FORCE_LOGOUT_STORAGE_KEY = 'mandap_admin_force_logout';
const HEARTBEAT_MIN_INTERVAL_MS = 5 * 60 * 1000; // Slide server cookie + refresh JWT at most every 5m

function resolveSessionStartMs(initialMs?: number | null): number {
  const now = Date.now();
  const validInitial =
    typeof initialMs === 'number' && Number.isFinite(initialMs) && initialMs > 0 && initialMs <= now
      ? initialMs
      : null;

  let validStored: number | null = null;
  if (typeof window !== 'undefined') {
    try {
      const raw = Number(window.localStorage.getItem(LAST_ACTIVE_STORAGE_KEY));
      if (Number.isFinite(raw) && raw > 0 && raw <= now) {
        validStored = raw;
      }
    } catch {
      // Ignore storage errors
    }
  }

  if (validInitial !== null && validStored !== null) {
    return Math.max(validInitial, validStored);
  }
  return validInitial ?? validStored ?? now;
}

function computeRemainingSeconds(startMs: number, now = Date.now()): number {
  const remainingMs = ADMIN_IDLE_TIMEOUT_MS - (now - startMs);
  if (remainingMs <= 0) return 0;
  return Math.max(1, Math.ceil(remainingMs / 1000));
}

export function formatCountdownHms(totalSeconds: number): string {
  const clamped = Math.max(0, Math.floor(totalSeconds));
  const hours = Math.floor(clamped / 3600);
  const minutes = Math.floor((clamped % 3600) / 60);
  const seconds = clamped % 60;
  return [hours, minutes, seconds].map((n) => String(n).padStart(2, '0')).join(':');
}

interface SessionTimeoutContextValue {
  subscribe: (listener: () => void) => () => void;
  getSnapshot: () => number | null;
  resetSessionTimer: () => void;
}

const noopSubscribe = () => () => {};
const nullSnapshot = () => null;

const SessionTimeoutContext = createContext<SessionTimeoutContextValue>({
  subscribe: noopSubscribe,
  getSnapshot: nullSnapshot,
  resetSessionTimer: () => {},
});

export function useSessionTimeout() {
  const ctx = useContext(SessionTimeoutContext);
  const remainingSeconds = useSyncExternalStore(ctx.subscribe, ctx.getSnapshot, nullSnapshot);
  return {
    remainingSeconds,
    resetSessionTimer: ctx.resetSessionTimer,
  };
}

export default function AdminSessionTimeout({
  enabled,
  initialSessionStartMs = null,
  children,
}: {
  enabled: boolean;
  initialSessionStartMs?: number | null;
  children?: React.ReactNode;
}) {
  const router = useRouter();
  const [showWarning, setShowWarning] = useState(false);
  const [secondsLeft, setSecondsLeft] = useState(60);
  const remainingSecondsRef = useRef<number | null>(
    enabled ? computeRemainingSeconds(resolveSessionStartMs(initialSessionStartMs)) : null,
  );
  const listenersRef = useRef<Set<() => void>>(new Set());
  const showWarningRef = useRef<boolean>(false);
  const lastActivityRef = useRef<number>(0);
  const lastHeartbeatRef = useRef<number>(0);
  const isLoggingOutRef = useRef<boolean>(false);
  const routerRef = useRef(router);

  const updateRemainingSeconds = useCallback((next: number | null) => {
    if (remainingSecondsRef.current === next) return;
    remainingSecondsRef.current = next;
    listenersRef.current.forEach((listener) => listener());
  }, []);

  useEffect(() => {
    updateRemainingSeconds(
      enabled ? computeRemainingSeconds(resolveSessionStartMs(initialSessionStartMs)) : null,
    );
  }, [enabled, initialSessionStartMs, updateRemainingSeconds]);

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
      updateRemainingSeconds(0);

      try {
        localStorage.removeItem(LAST_ACTIVE_STORAGE_KEY);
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
    [updateRemainingSeconds],
  );

  const sendHeartbeat = useCallback(async () => {
    const now = Date.now();
    if (now - lastHeartbeatRef.current < HEARTBEAT_MIN_INTERVAL_MS) return;
    lastHeartbeatRef.current = now;
    try {
      const res = await fetch('/api/auth/heartbeat', { method: 'POST' });
      if (res.status === 401) {
        await performAutoLogout('session_timeout');
        return;
      }
      if (!res.ok) {
        // Retry transient 503/403 after ~30s instead of locking out for 5 minutes
        lastHeartbeatRef.current = now - HEARTBEAT_MIN_INTERVAL_MS + 30_000;
        return;
      }
      const confirmedNow = Date.now();
      lastActivityRef.current = confirmedNow;
      updateRemainingSeconds(ADMIN_IDLE_TIMEOUT_SECONDS);
      try {
        localStorage.setItem(LAST_ACTIVE_STORAGE_KEY, String(confirmedNow));
      } catch {
        // Ignore storage errors
      }
    } catch {
      lastHeartbeatRef.current = now - HEARTBEAT_MIN_INTERVAL_MS + 30_000;
    }
  }, [performAutoLogout, updateRemainingSeconds]);

  const recordActivity = useCallback(
    (forceHeartbeat = false) => {
      if (isLoggingOutRef.current) return;
      // Ignore accidental noise while warning modal is open unless user clicks Stay Signed In
      if (showWarningRef.current && !forceHeartbeat) return;

      if (!forceHeartbeat) {
        const now = Date.now();
        lastActivityRef.current = now;
        updateRemainingSeconds(ADMIN_IDLE_TIMEOUT_SECONDS);

        try {
          localStorage.setItem(LAST_ACTIVE_STORAGE_KEY, String(now));
        } catch {
          // Ignore storage errors
        }
      } else {
        lastHeartbeatRef.current = 0;
      }
      void sendHeartbeat();
    },
    [sendHeartbeat, updateRemainingSeconds],
  );

  const recordActivityRef = useRef(recordActivity);
  const performAutoLogoutRef = useRef(performAutoLogout);
  useEffect(() => {
    recordActivityRef.current = recordActivity;
    performAutoLogoutRef.current = performAutoLogout;
  }, [recordActivity, performAutoLogout]);

  useEffect(() => {
    if (!enabled) return;

    const startMs = resolveSessionStartMs(initialSessionStartMs);
    lastActivityRef.current = startMs;
    lastHeartbeatRef.current = startMs;
    try {
      localStorage.setItem(LAST_ACTIVE_STORAGE_KEY, String(startMs));
    } catch {
      // Ignore storage errors
    }

    const initialRemaining = computeRemainingSeconds(startMs);
    if (initialRemaining <= 0) {
      updateRemainingSeconds(0);
      void performAutoLogoutRef.current('session_timeout');
      return;
    }
    updateRemainingSeconds(initialRemaining);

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
          updateRemainingSeconds(computeRemainingSeconds(synced));
        }
      }
    };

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
        updateRemainingSeconds(0);
        void performAutoLogoutRef.current('session_timeout');
        return;
      }

      const remainingMs = ADMIN_IDLE_TIMEOUT_MS - idleMs;
      const totalRemSeconds = Math.max(1, Math.ceil(remainingMs / 1000));
      updateRemainingSeconds(totalRemSeconds);

      if (remainingMs <= ADMIN_WARNING_BEFORE_LOGOUT_MS) {
        if (!showWarningRef.current) {
          showWarningRef.current = true;
          setShowWarning(true);
        }
        setSecondsLeft(totalRemSeconds);
      } else if (showWarningRef.current) {
        showWarningRef.current = false;
        setShowWarning(false);
      }
    }, 1000);

    return () => {
      window.clearInterval(interval);
      document.removeEventListener('visibilitychange', onVisibilityChange);
      window.removeEventListener('storage', onStorageSync);
    };
  }, [enabled, initialSessionStartMs, updateRemainingSeconds]);

  const handleStaySignedIn = useCallback(() => {
    showWarningRef.current = false;
    setShowWarning(false);
    recordActivity(true);
  }, [recordActivity]);

  const subscribe = useCallback((listener: () => void) => {
    listenersRef.current.add(listener);
    return () => {
      listenersRef.current.delete(listener);
    };
  }, []);

  const getSnapshot = useCallback(
    () => (enabled ? remainingSecondsRef.current : null),
    [enabled],
  );

  const contextValue = useMemo<SessionTimeoutContextValue>(
    () => ({
      subscribe,
      getSnapshot,
      resetSessionTimer: handleStaySignedIn,
    }),
    [subscribe, getSnapshot, handleStaySignedIn],
  );

  return (
    <SessionTimeoutContext.Provider value={contextValue}>
      {children}

      {enabled && (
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
      )}
    </SessionTimeoutContext.Provider>
  );
}
