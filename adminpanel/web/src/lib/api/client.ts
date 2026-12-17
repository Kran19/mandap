import { cache } from 'react';
import { cookies, headers } from 'next/headers';
import { ApiError, CurrentAdminUser } from '@/types';
import {
  ADMIN_IDLE_TIMEOUT_MS,
  ADMIN_IDLE_TIMEOUT_SECONDS,
  ADMIN_LAST_ACTIVE_COOKIE,
  decodeJwtPayload,
  getCachedRefreshedTokens,
  hasConsistentJwtSubjects,
  hasValidUnexpiredJwtStructure,
  isAdminIdleExpired,
  isCookieSecure,
  isJwtExpiredOrExpiring,
  refreshSessionTokens,
  signAdminLastActive,
  verifyAdminLastActive,
} from '@/lib/auth/session';
import { extractClientForwardHeaders } from '@/lib/api/forward-headers';
import { API_URL, hasActiveAdminRole } from '@/lib/api/config';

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

function isReadOnlyCookieStoreError(err: unknown): boolean {
  const msg = err instanceof Error ? err.message : String(err ?? '');
  return /Cookies can only be modified|ReadonlyRequestCookies/i.test(msg);
}

async function getForwardedProto(): Promise<string | null> {
  try {
    return (await headers()).get('x-forwarded-proto');
  } catch {
    return null;
  }
}

export async function setAuthCookies(
  accessToken: string,
  refreshToken: string,
  preserveLastActive = false,
) {
  const isSecure = isCookieSecure(await getForwardedProto());
  const subject =
    decodeJwtPayload(accessToken)?.sub ?? decodeJwtPayload(refreshToken)?.sub;

  let cookieMaxAge = ADMIN_IDLE_TIMEOUT_SECONDS;
  let signedLastActive: string | null = null;

  // Compute/verify HMAC cookies BEFORE mutating cookie store so missing secret fails fast
  if (preserveLastActive) {
    const cookieStore = await cookies();
    const rawLastActive = cookieStore.get(ADMIN_LAST_ACTIVE_COOKIE)?.value;
    const verifiedLastActive = await verifyAdminLastActive(rawLastActive, subject);
    if (verifiedLastActive !== null) {
      cookieMaxAge = Math.max(
        1,
        Math.ceil((ADMIN_IDLE_TIMEOUT_MS - (Date.now() - verifiedLastActive)) / 1000),
      );
    }
  } else if (subject) {
    signedLastActive = await signAdminLastActive(Date.now(), subject);
  }

  try {
    const cookieStore = await cookies();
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

    if (signedLastActive !== null) {
      cookieStore.set(ADMIN_LAST_ACTIVE_COOKIE, signedLastActive, {
        httpOnly: true,
        secure: isSecure,
        sameSite: 'lax',
        path: '/',
        maxAge: ADMIN_IDLE_TIMEOUT_SECONDS,
      });
    }
  } catch (err) {
    if (!isReadOnlyCookieStoreError(err)) {
      throw err;
    }
    // Server Components cannot mutate cookies directly (proxy.ts handles proactive refresh before SSR)
  }
}

export type HeartbeatResult = 'active' | 'unauthorized' | 'unavailable';

async function getForwardedClientHeaders(): Promise<Record<string, string>> {
  try {
    return extractClientForwardHeaders(await headers());
  } catch {
    return {};
  }
}

export async function touchAdminSessionActivity(): Promise<HeartbeatResult> {
  const cookieStore = await cookies();
  const isSecure = isCookieSecure(await getForwardedProto());
  let accessToken = cookieStore.get('accessToken')?.value;
  let refreshToken = cookieStore.get('refreshToken')?.value;
  const rawLastActive = cookieStore.get(ADMIN_LAST_ACTIVE_COOKIE)?.value;

  if (!accessToken && !refreshToken) return 'unauthorized';
  if (
    (!hasValidUnexpiredJwtStructure(accessToken) &&
      !hasValidUnexpiredJwtStructure(refreshToken)) ||
    !hasConsistentJwtSubjects(accessToken, refreshToken)
  ) {
    await clearAuthCookies();
    return 'unauthorized';
  }

  if (await isAdminIdleExpired(rawLastActive, refreshToken || accessToken)) {
    await clearAuthCookies();
    return 'unauthorized';
  }

  const forwardedHeaders = await getForwardedClientHeaders();

  // Proactively rotate tokens from this Route Handler (writable cookies) before SSR hits 401
  if (refreshToken && isJwtExpiredOrExpiring(accessToken, 5 * 60 * 1000)) {
    const { tokens, authRejected } = await refreshSessionTokens(
      refreshToken,
      API_URL,
      forwardedHeaders,
    );
    if (tokens) {
      accessToken = tokens.accessToken;
      refreshToken = tokens.refreshToken;
      // Persist rotated tokens immediately so a subsequent transient /me outage never loses them
      await setAuthCookies(accessToken, refreshToken, true);
    } else if (authRejected || !hasValidUnexpiredJwtStructure(accessToken)) {
      if (authRejected) {
        await clearAuthCookies();
        return 'unauthorized';
      }
      return 'unavailable';
    }
  }

  if (!accessToken) {
    return 'unauthorized';
  }

  let meRes: Response;
  try {
    // Verify backend session revocation & active admin role before extending idle timeout
    meRes = await fetch(`${API_URL}/api/v1/admin/me`, {
      method: 'GET',
      headers: {
        Authorization: `Bearer ${accessToken}`,
        ...forwardedHeaders,
      },
      cache: 'no-store',
      signal: AbortSignal.timeout(5_000),
    });
  } catch {
    return 'unavailable';
  }

  if (meRes.status === 401 || meRes.status === 403) {
    await clearAuthCookies();
    return 'unauthorized';
  }
  if (!meRes.ok) {
    return 'unavailable';
  }

  const meData = (await meRes.json().catch(() => null)) as {
    roles?: Array<{ isActive?: boolean }>;
  } | null;
  if (!hasActiveAdminRole(meData?.roles)) {
    await clearAuthCookies();
    return 'unauthorized';
  }

  const subject =
    decodeJwtPayload(refreshToken)?.sub ?? decodeJwtPayload(accessToken)?.sub;
  if (!subject) {
    await clearAuthCookies();
    return 'unauthorized';
  }

  const signedLastActive = await signAdminLastActive(Date.now(), subject);
  cookieStore.set(ADMIN_LAST_ACTIVE_COOKIE, signedLastActive, {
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
  return 'active';
}

async function handleTokenRefresh(): Promise<string | null> {
  const refreshToken = await getRefreshToken();
  if (!refreshToken) {
    return null;
  }

  const forwardedHeaders = await getForwardedClientHeaders();
  const { tokens, authRejected } = await refreshSessionTokens(
    refreshToken,
    API_URL,
    forwardedHeaders,
  );
  if (!tokens) {
    if (authRejected) {
      await clearAuthCookies();
    }
    return null;
  }

  await setAuthCookies(tokens.accessToken, tokens.refreshToken, true);
  return tokens.accessToken;
}

export const getCurrentAdminUser = cache(async (): Promise<CurrentAdminUser> => {
  return fetchApi<CurrentAdminUser>('/api/v1/admin/me');
});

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

  if (
    !hasConsistentJwtSubjects(token, refreshToken) ||
    (await isAdminIdleExpired(rawLastActive, refreshToken || token))
  ) {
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

  let forwardedClientHeaders: Record<string, string> = {};
  try {
    forwardedClientHeaders = extractClientForwardHeaders(await headers());
  } catch {
    // Outside Next.js request context
  }

  const requestHeaders = {
    'Content-Type': 'application/json',
    ...forwardedClientHeaders,
    ...(options.headers as Record<string, string>),
  } as Record<string, string>;

  if (token) {
    requestHeaders['Authorization'] = `Bearer ${token}`;
  }

  let res = await fetch(`${API_URL}${endpoint}`, {
    cache: 'no-store',
    signal: options.signal ?? AbortSignal.timeout(10_000),
    ...options,
    headers: requestHeaders,
  });

  if (res.status === 401 && (token || refreshToken)) {
    const refreshedAccess = await handleTokenRefresh();
    if (refreshedAccess) {
      requestHeaders['Authorization'] = `Bearer ${refreshedAccess}`;
      res = await fetch(`${API_URL}${endpoint}`, {
        cache: 'no-store',
        signal: options.signal ?? AbortSignal.timeout(10_000),
        ...options,
        headers: requestHeaders,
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
