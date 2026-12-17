import { describe, it, expect, vi, afterEach } from 'vitest';
import { POST } from './route';

vi.mock('@/lib/api/client', () => ({
  setAuthCookies: vi.fn(async () => {}),
}));

describe('POST /api/auth/login', () => {
  afterEach(() => {
    vi.unstubAllGlobals();
  });

  it('rejects cross-origin requests with 403', async () => {
    const req = new Request('https://admin.example.com/api/auth/login', {
      method: 'POST',
      headers: {
        host: 'admin.example.com',
        origin: 'https://evil.example.com',
        'content-type': 'application/json',
      },
      body: JSON.stringify({ email: 'a@b.com', password: 'Password123' }),
    });
    const res = await POST(req);
    expect(res.status).toBe(403);
    expect(res.headers.get('cache-control')).toBe('no-store, private');
  });

  it('rejects non-JSON Content-Type with 415 and oversized credentials with 400', async () => {
    const wrongType = new Request('https://admin.example.com/api/auth/login', {
      method: 'POST',
      headers: {
        host: 'admin.example.com',
        origin: 'https://admin.example.com',
        'content-type': 'text/plain',
      },
      body: '{}',
    });
    expect((await POST(wrongType)).status).toBe(415);

    const tooLong = new Request('https://admin.example.com/api/auth/login', {
      method: 'POST',
      headers: {
        host: 'admin.example.com',
        origin: 'https://admin.example.com',
        'content-type': 'application/json',
      },
      body: JSON.stringify({ email: 'a@b.com', password: 'x'.repeat(200) }),
    });
    expect((await POST(tooLong)).status).toBe(400);
  });

  it('revokes non-admin session with Bearer auth and forwarded client headers', async () => {
    const fetchMock = vi
      .fn()
      .mockResolvedValueOnce({
        ok: true,
        status: 200,
        text: async () => JSON.stringify({ accessToken: 'acc-1', refreshToken: 'ref-1' }),
      })
      .mockResolvedValueOnce({
        ok: true,
        status: 200,
        json: async () => ({ roles: [] }),
      })
      .mockResolvedValueOnce({
        ok: true,
        status: 200,
      });
    vi.stubGlobal('fetch', fetchMock);

    const req = new Request('https://admin.example.com/api/auth/login', {
      method: 'POST',
      headers: {
        host: 'admin.example.com',
        origin: 'https://admin.example.com',
        'content-type': 'application/json',
        'x-real-ip': '203.0.113.55',
        'user-agent': 'AdminTest/1.0',
      },
      body: JSON.stringify({ email: 'user@example.com', password: 'Password123' }),
    });

    const res = await POST(req);
    expect(res.status).toBe(403);
    expect(fetchMock).toHaveBeenCalledTimes(3);
    const logoutCall = fetchMock.mock.calls[2];
    expect(logoutCall[0]).toContain('/api/v1/auth/logout');
    expect(logoutCall[1]?.headers).toEqual(
      expect.objectContaining({
        Authorization: 'Bearer acc-1',
        'X-Real-IP': '203.0.113.55',
        'User-Agent': 'AdminTest/1.0',
      }),
    );
  });
});
