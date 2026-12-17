import { describe, it, expect, vi, afterEach } from 'vitest';
import { NextRequest } from 'next/server';
import { proxy } from './proxy';
import { ADMIN_LAST_ACTIVE_COOKIE, signAdminLastActive } from '@/lib/auth/session';

function makeJwt(payload: Record<string, unknown>): string {
  const header = Buffer.from(JSON.stringify({ alg: 'HS256', typ: 'JWT' })).toString('base64url');
  const body = Buffer.from(JSON.stringify(payload)).toString('base64url');
  return `${header}.${body}.sig`;
}

describe('proxy auth & Host-spoof immunity', () => {
  const origAppOrigin = process.env.APP_ORIGIN;

  afterEach(() => {
    vi.unstubAllGlobals();
    if (origAppOrigin === undefined) {
      delete process.env.APP_ORIGIN;
    } else {
      process.env.APP_ORIGIN = origAppOrigin;
    }
  });

  it('redirects unauthenticated /admin requests with safe relative Location ignoring spoofed Host', async () => {
    delete process.env.APP_ORIGIN;
    const req = new NextRequest('https://evil.attacker.com/admin/users', {
      headers: { host: 'evil.attacker.com', 'x-forwarded-host': 'evil.attacker.com' },
    });
    const res = await proxy(req);
    expect(res.status).toBe(307);
    expect(res.headers.get('location')).toBe('/login');
    expect(res.headers.get('cache-control')).toBe('no-store, private');
  });

  it('redirects using configured APP_ORIGIN when set', async () => {
    process.env.APP_ORIGIN = 'https://mandap.example.com';
    const req = new NextRequest('https://evil.attacker.com/admin', {
      headers: { host: 'evil.attacker.com' },
    });
    const res = await proxy(req);
    expect(res.status).toBe(307);
    expect(res.headers.get('location')).toBe('https://mandap.example.com/login');
  });

  it('rejects mismatched accessToken and refreshToken subjects as timed out / invalid', async () => {
    delete process.env.APP_ORIGIN;
    const futureExp = Math.floor(Date.now() / 1000) + 3600;
    const access = makeJwt({ sub: 'user-a', exp: futureExp });
    const refresh = makeJwt({ sub: 'user-b', exp: futureExp });
    const signedActive = await signAdminLastActive(Date.now(), 'user-b');

    const req = new NextRequest('http://localhost:3000/admin/users', {
      headers: {
        cookie: `accessToken=${access}; refreshToken=${refresh}; ${ADMIN_LAST_ACTIVE_COOKIE}=${signedActive}`,
      },
    });
    const res = await proxy(req);
    expect(res.status).toBe(307);
    expect(res.headers.get('location')).toBe('/login');
  });

  it('allows valid matching session on /admin and redirects /login to /admin', async () => {
    delete process.env.APP_ORIGIN;
    const futureExp = Math.floor(Date.now() / 1000) + 3600;
    const access = makeJwt({ sub: 'admin-1', exp: futureExp });
    const refresh = makeJwt({ sub: 'admin-1', exp: futureExp });
    const signedActive = await signAdminLastActive(Date.now() - 1000, 'admin-1');
    const cookie = `accessToken=${access}; refreshToken=${refresh}; ${ADMIN_LAST_ACTIVE_COOKIE}=${signedActive}`;

    const adminReq = new NextRequest('http://localhost:3000/admin', { headers: { cookie } });
    const adminRes = await proxy(adminReq);
    expect(adminRes.status).toBe(200);

    const loginReq = new NextRequest('http://localhost:3000/login', { headers: { cookie } });
    const loginRes = await proxy(loginReq);
    expect(loginRes.status).toBe(307);
    expect(loginRes.headers.get('location')).toBe('/admin');
  });
});
