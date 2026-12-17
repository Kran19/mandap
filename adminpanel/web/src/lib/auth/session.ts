export const ADMIN_IDLE_TIMEOUT_SECONDS = 2 * 60 * 60; // 2 hours
export const ADMIN_IDLE_TIMEOUT_MS = ADMIN_IDLE_TIMEOUT_SECONDS * 1000;
export const ADMIN_LAST_ACTIVE_COOKIE = 'adminLastActive';
const MAX_CLOCK_SKEW_MS = 60_000;
const CLEAR_SESSION_TOKEN_TTL_MS = 60_000;

export interface DecodedJwtPayload {
  sub?: string;
  exp?: number;
  iat?: number;
}

export interface RefreshedTokenPair {
  accessToken: string;
  refreshToken: string;
}

const textEncoder = new TextEncoder();
let cachedHmacSecret: string | null = null;
let cachedHmacKey: Promise<CryptoKey> | null = null;

function getSessionSecret(): string {
  const secret = process.env.ADMIN_SESSION_SECRET?.trim();
  if (secret && secret.length >= 16) {
    return secret;
  }
  if (process.env.NODE_ENV === 'production') {
    throw new Error('ADMIN_SESSION_SECRET must be configured (>= 16 chars) in production.');
  }
  return (
    secret ||
    process.env.JWT_ACCESS_SECRET ||
    process.env.JWT_SECRET ||
    'dev-admin-session-fallback-key'
  );
}

async function getHmacKey(): Promise<CryptoKey> {
  const secret = getSessionSecret();
  if (!cachedHmacKey || cachedHmacSecret !== secret) {
    cachedHmacSecret = secret;
    cachedHmacKey = globalThis.crypto.subtle.importKey(
      'raw',
      textEncoder.encode(secret),
      { name: 'HMAC', hash: 'SHA-256' },
      false,
      ['sign'],
    );
  }
  return cachedHmacKey;
}

async function computeHmacHex(message: string): Promise<string> {
  const key = await getHmacKey();
  const sigBuffer = await globalThis.crypto.subtle.sign(
    'HMAC',
    key,
    textEncoder.encode(message),
  );
  const bytes = new Uint8Array(sigBuffer);
  let hex = '';
  for (let i = 0; i < bytes.length; i++) {
    hex += bytes[i].toString(16).padStart(2, '0');
  }
  return hex;
}

function timingSafeHexEqual(a: string, b: string): boolean {
  if (a.length !== b.length || a.length === 0) return false;
  let diff = 0;
  for (let i = 0; i < a.length; i++) {
    diff |= a.charCodeAt(i) ^ b.charCodeAt(i);
  }
  return diff === 0;
}

export async function signAdminLastActive(
  timestampMs: number,
  subject: string,
): Promise<string> {
  const rounded = Math.trunc(timestampMs);
  const sig = await computeHmacHex(`lastActive:${subject}:${rounded}`);
  return `${rounded}.${sig}`;
}

export async function verifyAdminLastActive(
  raw: string | undefined,
  subject: string | undefined,
): Promise<number | null> {
  if (!raw || !subject) return null;
  const dotIdx = raw.indexOf('.');
  if (dotIdx <= 0) return null;

  const tsPart = raw.slice(0, dotIdx);
  const sigPart = raw.slice(dotIdx + 1);
  if (!/^\d+$/.test(tsPart) || !/^[0-9a-f]{64}$/i.test(sigPart)) {
    return null;
  }

  const ts = Number(tsPart);
  if (!Number.isFinite(ts) || ts <= 0 || ts > Date.now() + MAX_CLOCK_SKEW_MS) {
    return null;
  }

  const expectedSig = await computeHmacHex(`lastActive:${subject}:${ts}`);
  if (!timingSafeHexEqual(sigPart.toLowerCase(), expectedSig)) {
    return null;
  }
  return ts;
}

export async function signClearSessionToken(
  subject?: string,
  ttlMs: number = CLEAR_SESSION_TOKEN_TTL_MS,
): Promise<string> {
  const boundSubject = subject?.trim() || 'anon';
  const expiresAt = Math.trunc(Date.now() + ttlMs);
  const nonce = globalThis.crypto.randomUUID();
  const payload = `${expiresAt}.${nonce}`;
  const sig = await computeHmacHex(`clearSession:${boundSubject}:${payload}`);
  return `${payload}.${sig}`;
}

export async function verifyClearSessionToken(
  token: string | null,
  expectedSubject?: string,
): Promise<boolean> {
  if (!token) return false;
  const parts = token.split('.');
  if (parts.length !== 3) return false;

  const [expPart, nonce, sig] = parts;
  if (!/^\d+$/.test(expPart) || !nonce || !/^[0-9a-f]{64}$/i.test(sig)) {
    return false;
  }

  const exp = Number(expPart);
  if (!Number.isFinite(exp) || exp < Date.now()) {
    return false;
  }

  const boundSubject = expectedSubject?.trim() || 'anon';
  const expectedSig = await computeHmacHex(`clearSession:${boundSubject}:${expPart}.${nonce}`);
  return timingSafeHexEqual(sig.toLowerCase(), expectedSig);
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

export function hasConsistentJwtSubjects(
  accessToken: string | undefined,
  refreshToken: string | undefined,
): boolean {
  const accessSub = decodeJwtPayload(accessToken)?.sub;
  const refreshSub = decodeJwtPayload(refreshToken)?.sub;
  if (accessSub && refreshSub && accessSub !== refreshSub) {
    return false;
  }
  return true;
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

export async function isAdminIdleExpired(
  rawLastActive: string | undefined,
  fallbackToken?: string,
): Promise<boolean> {
  const payload = decodeJwtPayload(fallbackToken);
  if (!payload?.sub) return true;

  const verifiedMs = await verifyAdminLastActive(rawLastActive, payload.sub);
  if (verifiedMs === null) {
    return true;
  }
  return Date.now() - verifiedMs > ADMIN_IDLE_TIMEOUT_MS;
}

export function hasValidUnexpiredJwtStructure(token: string | undefined): boolean {
  return !isJwtExpiredOrExpiring(token, 0);
}

// Deduplicate concurrent refresh calls and briefly retain rotated pairs so parallel
// Next.js Server Components / prefetches sharing a refreshToken don't trigger reuse revocation.
const inflightRefreshes = new Map<
  string,
  Promise<{ tokens: RefreshedTokenPair | null; authRejected: boolean }>
>();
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
  forwardHeaders?: Record<string, string>,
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
    return inflight;
  }

  const job = (async (): Promise<{
    tokens: RefreshedTokenPair | null;
    authRejected: boolean;
  }> => {
    try {
      const res = await fetch(`${apiUrl}/api/v1/auth/refresh`, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          ...(forwardHeaders ?? {}),
        },
        body: JSON.stringify({ refreshToken }),
        cache: 'no-store',
        signal: AbortSignal.timeout(8_000),
      });

      if (!res.ok) {
        return {
          tokens: null,
          authRejected: res.status === 401 || res.status === 403,
        };
      }

      const data = (await res.json()) as Partial<RefreshedTokenPair>;
      if (!data.accessToken || !data.refreshToken) {
        return { tokens: null, authRejected: true };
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
      return { tokens, authRejected: false };
    } catch {
      return { tokens: null, authRejected: false };
    } finally {
      inflightRefreshes.delete(refreshToken);
    }
  })();

  inflightRefreshes.set(refreshToken, job);
  return job;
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
