export const ADMIN_IDLE_TIMEOUT_SECONDS = 2 * 60 * 60; // 2 hours
export const ADMIN_IDLE_TIMEOUT_MS = ADMIN_IDLE_TIMEOUT_SECONDS * 1000;
export const ADMIN_LAST_ACTIVE_COOKIE = 'adminLastActive';

export interface DecodedJwtPayload {
  sub?: string;
  exp?: number;
  iat?: number;
}

export interface RefreshedTokenPair {
  accessToken: string;
  refreshToken: string;
}

export function decodeJwtPayload(token: string | undefined): DecodedJwtPayload | null {
  if (!token) return null;
  const parts = token.split('.');
  if (parts.length !== 3 || !parts[1]) return null;
  try {
    const base64 = parts[1].replace(/-/g, '+').replace(/_/g, '/');
    const padded = base64.padEnd(Math.ceil(base64.length / 4) * 4, '=');
    const payload = JSON.parse(atob(padded)) as DecodedJwtPayload;
    if (!payload || typeof payload.sub !== 'string' || !payload.sub) {
      return null;
    }
    return payload;
  } catch {
    return null;
  }
}

export function isCookieSecure(forwardedProto?: string | null): boolean {
  if (process.env.HTTPS_ENABLED === 'true') return true;
  if (process.env.HTTPS_ENABLED === 'false') return false;
  if (forwardedProto === 'https') return true;
  return process.env.NODE_ENV === 'production';
}

export function isJwtExpiredOrExpiring(
  token: string | undefined,
  bufferMs: number = 0,
): boolean {
  const payload = decodeJwtPayload(token);
  if (!payload) return true;
  if (typeof payload.exp !== 'number' || !Number.isFinite(payload.exp)) return true;
  return payload.exp * 1000 - bufferMs <= Date.now();
}

export function isAdminIdleExpired(
  rawLastActive: string | undefined,
  fallbackToken?: string,
): boolean {
  if (rawLastActive) {
    const lastActiveMs = Number(rawLastActive);
    if (!Number.isFinite(lastActiveMs)) return true;
    return Date.now() - lastActiveMs > ADMIN_IDLE_TIMEOUT_MS;
  }

  const payload = decodeJwtPayload(fallbackToken);
  if (payload && typeof payload.iat === 'number' && Number.isFinite(payload.iat)) {
    return Date.now() - payload.iat * 1000 > ADMIN_IDLE_TIMEOUT_MS;
  }
  return true;
}

export function hasValidUnexpiredJwtStructure(token: string | undefined): boolean {
  return !isJwtExpiredOrExpiring(token, 0);
}

// Deduplicate concurrent refresh calls and briefly retain rotated pairs so parallel
// Next.js Server Components / prefetches sharing a refreshToken don't trigger reuse revocation.
const inflightRefreshes = new Map<string, Promise<RefreshedTokenPair | null>>();
const recentRefreshResults = new Map<string, { tokens: RefreshedTokenPair; cachedAt: number }>();
const RECENT_REFRESH_CACHE_MS = 15_000;

export function invalidateCachedRefreshToken(oldRefreshToken: string | undefined): void {
  if (!oldRefreshToken) return;
  recentRefreshResults.delete(oldRefreshToken);
  for (const [key, entry] of recentRefreshResults.entries()) {
    if (entry.tokens.refreshToken === oldRefreshToken) {
      recentRefreshResults.delete(key);
    }
  }
}

export function getCachedRefreshedTokens(oldRefreshToken: string): RefreshedTokenPair | null {
  const cached = recentRefreshResults.get(oldRefreshToken);
  if (!cached) return null;
  if (Date.now() - cached.cachedAt > RECENT_REFRESH_CACHE_MS) {
    recentRefreshResults.delete(oldRefreshToken);
    return null;
  }
  return cached.tokens;
}

export async function refreshSessionTokens(
  refreshToken: string,
  apiUrl: string,
): Promise<{ tokens: RefreshedTokenPair | null; authRejected: boolean }> {
  if (!refreshToken) {
    return { tokens: null, authRejected: true };
  }

  const cached = getCachedRefreshedTokens(refreshToken);
  if (cached) {
    return { tokens: cached, authRejected: false };
  }

  const inflight = inflightRefreshes.get(refreshToken);
  if (inflight) {
    const tokens = await inflight;
    return { tokens, authRejected: tokens === null };
  }

  let authRejected = false;
  const job = (async (): Promise<RefreshedTokenPair | null> => {
    try {
      const res = await fetch(`${apiUrl}/api/v1/auth/refresh`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ refreshToken }),
        cache: 'no-store',
        signal: AbortSignal.timeout(8_000),
      });

      if (!res.ok) {
        if (res.status === 401 || res.status === 403) {
          authRejected = true;
        }
        return null;
      }

      const data = (await res.json()) as Partial<RefreshedTokenPair>;
      if (!data.accessToken || !data.refreshToken) {
        authRejected = true;
        return null;
      }

      const tokens: RefreshedTokenPair = {
        accessToken: data.accessToken,
        refreshToken: data.refreshToken,
      };
      recentRefreshResults.set(refreshToken, { tokens, cachedAt: Date.now() });
      if (recentRefreshResults.size > 500) {
        const now = Date.now();
        for (const [k, entry] of recentRefreshResults.entries()) {
          if (now - entry.cachedAt > RECENT_REFRESH_CACHE_MS) {
            recentRefreshResults.delete(k);
          }
        }
        while (recentRefreshResults.size > 500) {
          const oldestKey = recentRefreshResults.keys().next().value;
          if (oldestKey === undefined) break;
          recentRefreshResults.delete(oldestKey);
        }
      }
      return tokens;
    } catch {
      return null;
    } finally {
      inflightRefreshes.delete(refreshToken);
    }
  })();

  inflightRefreshes.set(refreshToken, job);
  const tokens = await job;
  return { tokens, authRejected };
}

export function buildUpdatedCookieHeader(
  existingHeader: string | null,
  updates: Record<string, string>,
): string {
  const map = new Map<string, string>();
  if (existingHeader) {
    for (const pair of existingHeader.split(';')) {
      const eqIdx = pair.indexOf('=');
      if (eqIdx > 0) {
        const name = pair.slice(0, eqIdx).trim();
        const value = pair.slice(eqIdx + 1).trim();
        if (name) map.set(name, value);
      }
    }
  }
  for (const [key, val] of Object.entries(updates)) {
    map.set(key, encodeURIComponent(val));
  }
  return Array.from(map.entries())
    .map(([k, v]) => `${k}=${v}`)
    .join('; ');
}
