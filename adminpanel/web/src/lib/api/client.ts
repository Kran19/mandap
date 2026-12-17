import { cookies } from 'next/headers';
import { ApiError } from '@/types';
import {
  ADMIN_IDLE_TIMEOUT_MS,
  ADMIN_IDLE_TIMEOUT_SECONDS,
  ADMIN_LAST_ACTIVE_COOKIE,
  getCachedRefreshedTokens,
  hasValidUnexpiredJwtStructure,
  isAdminIdleExpired,
  isCookieSecure,
  isJwtExpiredOrExpiring,
  refreshSessionTokens,
} from '@/lib/auth/session';

// The server-side API_URL defaults to http://localhost:3000 but can be configured in .env
const API_URL = process.env.API_URL || 'http://localhost:3000';

export { ADMIN_IDLE_TIMEOUT_SECONDS, ADMIN_LAST_ACTIVE_COOKIE };

class ApiException extends Error {
  public status: number;
  public details?: unknown;

  constructor(error: ApiError) {
    super(error.message);
    this.status = error.status;
    this.details = error.details;
  }
}

async function getRefreshToken() {
  const cookieStore = await cookies();
  return cookieStore.get('refreshToken')?.value;
}

export async function clearAuthCookies() {
  try {
    const cookieStore = await cookies();
    cookieStore.delete('accessToken');
    cookieStore.delete('refreshToken');
    cookieStore.delete(ADMIN_LAST_ACTIVE_COOKIE);
  } catch {
    // Ignore error in Server Components where cookies are read-only
  }
}

export async function setAuthCookies(
  accessToken: string,
  refreshToken: string,
  preserveLastActive = false,
) {
  try {
    const cookieStore = await cookies();
    const isSecure = isCookieSecure();

    let cookieMaxAge = ADMIN_IDLE_TIMEOUT_SECONDS;
    if (preserveLastActive) {
      const rawLastActive = cookieStore.get(ADMIN_LAST_ACTIVE_COOKIE)?.value;
      const parsedLastActive = rawLastActive ? Number(rawLastActive) : NaN;
      if (Number.isFinite(parsedLastActive) && parsedLastActive > 0) {
        cookieMaxAge = Math.max(
          1,
          Math.ceil((ADMIN_IDLE_TIMEOUT_MS - (Date.now() - parsedLastActive)) / 1000),
        );
      }
    }

    cookieStore.set('accessToken', accessToken, {
      httpOnly: true,
      secure: isSecure,
      sameSite: 'lax',
      path: '/',
      maxAge: cookieMaxAge,
    });
    cookieStore.set('refreshToken', refreshToken, {
      httpOnly: true,
      secure: isSecure,
      sameSite: 'lax',
      path: '/',
      maxAge: cookieMaxAge,
    });

    if (!preserveLastActive) {
      cookieStore.set(ADMIN_LAST_ACTIVE_COOKIE, String(Date.now()), {
        httpOnly: true,
        secure: isSecure,
        sameSite: 'lax',
        path: '/',
        maxAge: ADMIN_IDLE_TIMEOUT_SECONDS,
      });
    }
  } catch {
    // Server Components cannot mutate cookies directly (proxy.ts handles proactive refresh before SSR)
  }
}

export async function touchAdminSessionActivity() {
  try {
    const cookieStore = await cookies();
    const isSecure = isCookieSecure();
    let accessToken = cookieStore.get('accessToken')?.value;
    let refreshToken = cookieStore.get('refreshToken')?.value;
    const rawLastActive = cookieStore.get(ADMIN_LAST_ACTIVE_COOKIE)?.value;

    if (!accessToken && !refreshToken) return false;
    if (
      !hasValidUnexpiredJwtStructure(accessToken) &&
      !hasValidUnexpiredJwtStructure(refreshToken)
    ) {
      await clearAuthCookies();
      return false;
    }

    if (isAdminIdleExpired(rawLastActive, refreshToken || accessToken)) {
      await clearAuthCookies();
      return false;
    }

    // Proactively rotate tokens from this Route Handler (writable cookies) before SSR hits 401
    if (refreshToken && isJwtExpiredOrExpiring(accessToken, 5 * 60 * 1000)) {
      const { tokens, authRejected } = await refreshSessionTokens(refreshToken, API_URL);
      if (tokens) {
        accessToken = tokens.accessToken;
        refreshToken = tokens.refreshToken;
      } else if (authRejected || !hasValidUnexpiredJwtStructure(accessToken)) {
        if (authRejected) {
          await clearAuthCookies();
        }
        return false;
      }
    }

    cookieStore.set(ADMIN_LAST_ACTIVE_COOKIE, String(Date.now()), {
      httpOnly: true,
      secure: isSecure,
      sameSite: 'lax',
      path: '/',
      maxAge: ADMIN_IDLE_TIMEOUT_SECONDS,
    });

    if (accessToken) {
      cookieStore.set('accessToken', accessToken, {
        httpOnly: true,
        secure: isSecure,
        sameSite: 'lax',
        path: '/',
        maxAge: ADMIN_IDLE_TIMEOUT_SECONDS,
      });
    }
    if (refreshToken) {
      cookieStore.set('refreshToken', refreshToken, {
        httpOnly: true,
        secure: isSecure,
        sameSite: 'lax',
        path: '/',
        maxAge: ADMIN_IDLE_TIMEOUT_SECONDS,
      });
    }
    return true;
  } catch {
    return false;
  }
}

async function handleTokenRefresh(): Promise<string | null> {
  const refreshToken = await getRefreshToken();
  if (!refreshToken) {
    return null;
  }

  const { tokens, authRejected } = await refreshSessionTokens(refreshToken, API_URL);
  if (!tokens) {
    if (authRejected) {
      await clearAuthCookies();
    }
    return null;
  }

  await setAuthCookies(tokens.accessToken, tokens.refreshToken, true);
  return tokens.accessToken;
}

export async function fetchApi<T>(endpoint: string, options: RequestInit = {}): Promise<T> {
  if (!endpoint.startsWith('/')) {
    throw new ApiException({
      status: 400,
      message: 'Invalid API endpoint path.',
    });
  }

  const cookieStore = await cookies();
  let token = cookieStore.get('accessToken')?.value;
  const refreshToken = cookieStore.get('refreshToken')?.value;
  const rawLastActive = cookieStore.get(ADMIN_LAST_ACTIVE_COOKIE)?.value;

  if (!token && !refreshToken) {
    throw new ApiException({
      status: 401,
      message: 'Authentication required.',
    });
  }

  if (isAdminIdleExpired(rawLastActive, refreshToken || token)) {
    throw new ApiException({
      status: 401,
      message: 'Session expired due to inactivity.',
    });
  }

  // If proxy/previous call just rotated this refresh token during an overlapping SSR request, reuse it
  if (refreshToken) {
    const cached = getCachedRefreshedTokens(refreshToken);
    if (cached) {
      token = cached.accessToken;
    } else if (!token || isJwtExpiredOrExpiring(token, 30_000)) {
      const refreshedAccess = await handleTokenRefresh();
      if (refreshedAccess) {
        token = refreshedAccess;
      }
    }
  }

  const headers = {
    'Content-Type': 'application/json',
    ...(options.headers as Record<string, string>),
  } as Record<string, string>;

  if (token) {
    headers['Authorization'] = `Bearer ${token}`;
  }

  let res = await fetch(`${API_URL}${endpoint}`, {
    cache: 'no-store',
    signal: options.signal ?? AbortSignal.timeout(10_000),
    ...options,
    headers,
  });

  if (res.status === 401 && (token || refreshToken)) {
    const refreshedAccess = await handleTokenRefresh();
    if (refreshedAccess) {
      headers['Authorization'] = `Bearer ${refreshedAccess}`;
      res = await fetch(`${API_URL}${endpoint}`, {
        cache: 'no-store',
        signal: options.signal ?? AbortSignal.timeout(10_000),
        ...options,
        headers,
      });
    }
  }

  if (!res.ok) {
    let errorData: ApiError;
    try {
      errorData = await res.json();
    } catch {
      errorData = { status: res.status, message: res.statusText };
    }
    throw new ApiException({
      status: res.status,
      message: errorData.message || res.statusText,
      details: errorData,
    });
  }

  // Support empty responses (e.g., 204 No Content)
  const text = await res.text();
  return text ? JSON.parse(text) : ({} as T);
}
