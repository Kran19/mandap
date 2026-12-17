import { describe, expect, it, vi } from 'vitest';
import { UnauthorizedException } from '@nestjs/common';
import { UserStatus } from '@prisma/client';
import { JwtStrategy } from './jwt.strategy.js';

describe('JwtStrategy', () => {
  const origAccessSecret = process.env.JWT_ACCESS_SECRET;

  beforeEach(() => {
    process.env.JWT_ACCESS_SECRET = 'test-access-secret-1234567890';
  });

  afterEach(() => {
    process.env.JWT_ACCESS_SECRET = origAccessSecret;
  });

  it('rejects access tokens whose jti has been blocklisted in Redis', async () => {
    const prisma: any = { user: { findUnique: vi.fn() } };
    const redis: any = {
      get: vi.fn(async (key: string) => (key === 'revoked_jti:jti-revoked' ? '1' : null)),
    };

    const strategy = new JwtStrategy(prisma, redis);
    await expect(
      strategy.validate({ sub: 'u1', jti: 'jti-revoked', iat: Math.floor(Date.now() / 1000) }),
    ).rejects.toThrow(UnauthorizedException);
    expect(prisma.user.findUnique).not.toHaveBeenCalled();
  });

  it('rejects access tokens issued before user_tokens_revoked_before cutoff', async () => {
    const nowSec = Math.floor(Date.now() / 1000);
    const prisma: any = { user: { findUnique: vi.fn() } };
    const redis: any = {
      get: vi.fn(async (key: string) =>
        key === 'user_tokens_revoked_before:u1' ? String(nowSec) : null,
      ),
    };

    const strategy = new JwtStrategy(prisma, redis);
    await expect(
      strategy.validate({ sub: 'u1', jti: 'jti-ok', iat: nowSec - 10 }),
    ).rejects.toThrow(UnauthorizedException);
  });

  it('allows active user when token is not revoked', async () => {
    const nowSec = Math.floor(Date.now() / 1000);
    const prisma: any = {
      user: { findUnique: vi.fn().mockResolvedValue({ id: 'u1', status: UserStatus.ACTIVE }) },
    };
    const redis: any = { get: vi.fn().mockResolvedValue(null) };

    const strategy = new JwtStrategy(prisma, redis);
    const user = await strategy.validate({ sub: 'u1', jti: 'jti-ok', iat: nowSec + 5 });
    expect(user).toEqual({ id: 'u1', status: UserStatus.ACTIVE });
  });
});
