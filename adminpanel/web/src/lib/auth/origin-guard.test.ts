import { describe, it, expect, afterEach } from 'vitest';
import { assertSameOrigin } from './origin-guard';

describe('assertSameOrigin', () => {
  const originalTrust = process.env.TRUST_X_FORWARDED_HOST;
  const originalOrigin = process.env.APP_ORIGIN;

  afterEach(() => {
    if (originalTrust === undefined) {
      delete process.env.TRUST_X_FORWARDED_HOST;
    } else {
      process.env.TRUST_X_FORWARDED_HOST = originalTrust;
    }
    if (originalOrigin === undefined) {
      delete process.env.APP_ORIGIN;
    } else {
      process.env.APP_ORIGIN = originalOrigin;
    }
  });

  it('matches exact protocol + host', () => {
    const req = new Request('https://admin.example.com/api/auth/logout', {
      method: 'POST',
      headers: {
        host: 'admin.example.com',
        origin: 'https://admin.example.com',
        'x-forwarded-proto': 'https',
      },
    });
    expect(assertSameOrigin(req)).toBe(true);
  });

  it('rejects scheme downgrade http origin against https request', () => {
    const req = new Request('https://admin.example.com/api/auth/logout', {
      method: 'POST',
      headers: {
        host: 'admin.example.com',
        origin: 'http://admin.example.com',
        'x-forwarded-proto': 'https',
      },
    });
    expect(assertSameOrigin(req)).toBe(false);
  });

  it('ignores spoofed x-forwarded-host by default', () => {
    const req = new Request('https://admin.example.com/api/auth/logout', {
      method: 'POST',
      headers: {
        host: 'admin.example.com',
        'x-forwarded-host': 'evil.attacker.com',
        origin: 'https://evil.attacker.com',
      },
    });
    expect(assertSameOrigin(req)).toBe(false);
  });
});
