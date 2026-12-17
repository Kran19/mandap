import { describe, it, expect, vi, afterEach } from 'vitest';
import {
  ADMIN_IDLE_TIMEOUT_MS,
  buildUpdatedCookieHeader,
  isAdminIdleExpired,
  isJwtExpiredOrExpiring,
  refreshSessionTokens,
  signAdminLastActive,
  signClearSessionToken,
  verifyAdminLastActive,
  verifyClearSessionToken,
} from './session';

function makeJwt(payload: Record<string, unknown>): string {
  const header = Buffer.from(JSON.stringify({ alg: 'HS256', typ: 'JWT' })).toString('base64url');
  const body = Buffer.from(JSON.stringify(payload)).toString('base64url');
  return `${header}.${body}.sig`;
}

describe('session token helpers', () => {
  afterEach(() => {
    vi.unstubAllGlobals();
  });

  it('deduplicates concurrent refreshSessionTokens calls and preserves authRejected', async () => {
    const fetchMock = vi.fn().mockResolvedValue({
      ok: true,
      status: 200,
      json: async () => ({
        accessToken: 'new_access',
        refreshToken: 'new_refresh',
      }),
    });
    vi.stubGlobal('fetch', fetchMock);

    const [first, second] = await Promise.all([
      refreshSessionTokens('old_refresh_unique_1', 'http://api:5000'),
      refreshSessionTokens('old_refresh_unique_1', 'http://api:5000'),
    ]);

    expect(fetchMock).toHaveBeenCalledTimes(1);
    expect(first).toEqual({
      tokens: { accessToken: 'new_access', refreshToken: 'new_refresh' },
      authRejected: false,
    });
    expect(second).toEqual({
      tokens: { accessToken: 'new_access', refreshToken: 'new_refresh' },
      authRejected: false,
    });
  });

  it('propagates authRejected=false to co-waiters on transient 502 error', async () => {
    const fetchMock = vi.fn().mockResolvedValue({
      ok: false,
      status: 502,
    });
    vi.stubGlobal('fetch', fetchMock);

    const [first, second] = await Promise.all([
      refreshSessionTokens('transient_fail_token', 'http://api:5000'),
      refreshSessionTokens('transient_fail_token', 'http://api:5000'),
    ]);

    expect(first.authRejected).toBe(false);
    expect(second.authRejected).toBe(false);
  });

  it('merges updated cookies safely into Cookie header string', () => {
    const updated = buildUpdatedCookieHeader('foo=bar; accessToken=old; refreshToken=oldR', {
      accessToken: 'freshAccess',
      adminLastActive: '12345',
    });

    expect(updated).toContain('foo=bar');
    expect(updated).toContain('accessToken=freshAccess');
    expect(updated).toContain('refreshToken=oldR');
    expect(updated).toContain('adminLastActive=12345');
  });

  it('treats JWT without numeric exp claim as expired', () => {
    const noExpToken = makeJwt({ sub: 'user-1' });
    expect(isJwtExpiredOrExpiring(noExpToken)).toBe(true);

    const validToken = makeJwt({ sub: 'user-1', exp: Math.floor(Date.now() / 1000) + 3600 });
    expect(isJwtExpiredOrExpiring(validToken)).toBe(false);
  });

  it('verifies HMAC-signed adminLastActive and rejects unsigned, future, or mismatched subject cookies', async () => {
    const token = makeJwt({ sub: 'user-1', iat: Math.floor(Date.now() / 1000), exp: Math.floor(Date.now() / 1000) + 3600 });
    const recentSigned = await signAdminLastActive(Date.now() - 1000, 'user-1');
    const expiredSigned = await signAdminLastActive(Date.now() - ADMIN_IDLE_TIMEOUT_MS - 1000, 'user-1');
    const futureSigned = await signAdminLastActive(Date.now() + 3600_000, 'user-1');
    const otherUserSigned = await signAdminLastActive(Date.now() - 1000, 'user-2');

    expect(await isAdminIdleExpired(recentSigned, token)).toBe(false);
    expect(await isAdminIdleExpired(expiredSigned, token)).toBe(true);
    expect(await isAdminIdleExpired(futureSigned, token)).toBe(true);
    expect(await isAdminIdleExpired(otherUserSigned, token)).toBe(true);
    expect(await isAdminIdleExpired(String(Date.now()), token)).toBe(true);
    expect(await isAdminIdleExpired(undefined, token)).toBe(true);
    expect(await verifyAdminLastActive('9999999999999', 'user-1')).toBeNull();
  });

  it('signs and verifies short-lived subject-bound clear-session tokens', async () => {
    const validAnon = await signClearSessionToken(undefined, 60_000);
    expect(await verifyClearSessionToken(validAnon)).toBe(true);
    expect(await verifyClearSessionToken(`${validAnon}tamper`)).toBe(false);

    const bound = await signClearSessionToken('admin-1', 60_000);
    expect(await verifyClearSessionToken(bound, 'admin-1')).toBe(true);
    expect(await verifyClearSessionToken(bound, 'admin-2')).toBe(false);
    expect(await verifyClearSessionToken(bound)).toBe(false);

    const expired = await signClearSessionToken('admin-1', -1000);
    expect(await verifyClearSessionToken(expired, 'admin-1')).toBe(false);
    expect(await verifyClearSessionToken(null, 'admin-1')).toBe(false);
  });

  it('throws in production when ADMIN_SESSION_SECRET is missing and forwards client headers on refresh', async () => {
    const origNodeEnv = process.env.NODE_ENV;
    const origSessionSecret = process.env.ADMIN_SESSION_SECRET;
    try {
      (process.env as Record<string, string | undefined>).NODE_ENV = 'production';
      delete process.env.ADMIN_SESSION_SECRET;
      await expect(signAdminLastActive(Date.now(), 'user-1')).rejects.toThrow(
        'ADMIN_SESSION_SECRET',
      );
    } finally {
      (process.env as Record<string, string | undefined>).NODE_ENV = origNodeEnv;
      if (origSessionSecret !== undefined) {
        process.env.ADMIN_SESSION_SECRET = origSessionSecret;
      } else {
        delete process.env.ADMIN_SESSION_SECRET;
      }
    }

    const fetchMock = vi.fn().mockResolvedValue({
      ok: true,
      status: 200,
      json: async () => ({ accessToken: 'a2', refreshToken: 'r2' }),
    });
    vi.stubGlobal('fetch', fetchMock);
    await refreshSessionTokens('refresh_with_headers_1', 'http://api:5000', {
      'X-Forwarded-For': '203.0.113.10',
      'User-Agent': 'TestAgent/1.0',
    });
    expect(fetchMock).toHaveBeenCalledWith(
      'http://api:5000/api/v1/auth/refresh',
      expect.objectContaining({
        headers: expect.objectContaining({
          'X-Forwarded-For': '203.0.113.10',
          'User-Agent': 'TestAgent/1.0',
        }),
      }),
    );
  });
});
