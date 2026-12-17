import { describe, it, expect, vi, afterEach } from 'vitest';
import {
  ADMIN_IDLE_TIMEOUT_MS,
  buildUpdatedCookieHeader,
  isAdminIdleExpired,
  isJwtExpiredOrExpiring,
  refreshSessionTokens,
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

  it('deduplicates concurrent refreshSessionTokens calls for the same refresh token', async () => {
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
    expect(first.tokens).toEqual({ accessToken: 'new_access', refreshToken: 'new_refresh' });
    expect(second.tokens).toEqual({ accessToken: 'new_access', refreshToken: 'new_refresh' });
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

  it('detects idle expiration from adminLastActive cookie and fails closed when missing', () => {
    expect(isAdminIdleExpired(String(Date.now() - ADMIN_IDLE_TIMEOUT_MS - 1000))).toBe(true);
    expect(isAdminIdleExpired(String(Date.now() - 1000))).toBe(false);
    expect(isAdminIdleExpired(undefined, undefined)).toBe(true);
  });
});
