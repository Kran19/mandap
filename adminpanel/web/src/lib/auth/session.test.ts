import { describe, it, expect, vi, afterEach } from 'vitest';
import {
  buildUpdatedCookieHeader,
  refreshSessionTokens,
} from './session';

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
});
