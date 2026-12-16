import { describe, it, expect, vi } from 'vitest';
import { RedisThrottlerStorage } from './redis-throttler.storage.js';

describe('RedisThrottlerStorage', () => {
  it('uses Redis eval for distributed rate-limit counters', async () => {
    const redisMock = {
      eval: vi.fn().mockResolvedValueOnce([1, 60000, 0, 0]).mockResolvedValueOnce([11, 59000, 1, 900000]),
    };

    const storage = new RedisThrottlerStorage(redisMock as any);

    const first = await storage.increment('k1', 60000, 10, 900000, 'default');
    expect(first).toEqual({
      totalHits: 1,
      timeToExpire: 60,
      isBlocked: false,
      timeToBlockExpire: 0,
    });

    const blocked = await storage.increment('k1', 60000, 10, 900000, 'default');
    expect(blocked).toEqual({
      totalHits: 11,
      timeToExpire: 59,
      isBlocked: true,
      timeToBlockExpire: 900,
    });
  });

  it('falls back to in-memory counting when Redis errors', async () => {
    const redisMock = {
      eval: vi.fn().mockRejectedValue(new Error('Connection refused')),
    };

    const storage = new RedisThrottlerStorage(redisMock as any);

    await expect(storage.increment('k2', 60000, 2, 60000, 'default')).resolves.toMatchObject({
      totalHits: 1,
      isBlocked: false,
    });
    await expect(storage.increment('k2', 60000, 2, 60000, 'default')).resolves.toMatchObject({
      totalHits: 2,
      isBlocked: false,
    });
    await expect(storage.increment('k2', 60000, 2, 60000, 'default')).resolves.toMatchObject({
      totalHits: 3,
      isBlocked: true,
    });
  });
});
