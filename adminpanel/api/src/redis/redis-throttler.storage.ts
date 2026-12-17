import { Injectable, Logger } from '@nestjs/common';
import { ThrottlerStorage } from '@nestjs/throttler';
import { ThrottlerStorageRecord } from '@nestjs/throttler/dist/throttler-storage-record.interface.js';
import type { Redis } from 'ioredis';

const INCREMENT_LUA = `
local hitsKey = KEYS[1]
local blockKey = KEYS[2]
local ttlMs = tonumber(ARGV[1])
local limit = tonumber(ARGV[2])
local blockDurationMs = tonumber(ARGV[3])

local blockTtl = redis.call('PTTL', blockKey)
if blockTtl and blockTtl > 0 then
  local currentHits = tonumber(redis.call('GET', hitsKey) or '0')
  local hitsTtl = tonumber(redis.call('PTTL', hitsKey) or '0')
  if hitsTtl < 0 then hitsTtl = ttlMs end
  return { currentHits, hitsTtl, 1, blockTtl }
end

local current = redis.call('INCR', hitsKey)
if current == 1 then
  redis.call('PEXPIRE', hitsKey, ttlMs)
end

local pttl = redis.call('PTTL', hitsKey)
if pttl < 0 then
  redis.call('PEXPIRE', hitsKey, ttlMs)
  pttl = ttlMs
end

if current > limit then
  redis.call('SET', blockKey, '1', 'PX', blockDurationMs)
  return { current, pttl, 1, blockDurationMs }
end

return { current, pttl, 0, 0 }
`;

interface FallbackEntry {
  hits: number;
  expiresAt: number;
  blockExpiresAt: number;
}

@Injectable()
export class RedisThrottlerStorage implements ThrottlerStorage {
  private readonly logger = new Logger(RedisThrottlerStorage.name);
  private readonly MAX_FALLBACK_ENTRIES = 10000;
  private readonly fallback = new Map<string, FallbackEntry>();

  constructor(private readonly redis: Redis) {}

  async increment(
    key: string,
    ttl: number,
    limit: number,
    blockDuration: number,
    throttlerName: string,
  ): Promise<ThrottlerStorageRecord> {
    const safeTtl = Math.max(1000, ttl);
    const safeBlockDuration = Math.max(1000, blockDuration || safeTtl);
    const hitsKey = `throttle:hits:${throttlerName}:${key}`;
    const blockKey = `throttle:block:${throttlerName}:${key}`;

    try {
      const result = (await this.redis.eval(
        INCREMENT_LUA,
        2,
        hitsKey,
        blockKey,
        String(safeTtl),
        String(limit),
        String(safeBlockDuration),
      )) as [number | string, number | string, number | string, number | string];

      const totalHits = Number(result?.[0] ?? 1);
      const timeToExpireMs = Number(result?.[1] ?? safeTtl);
      const isBlocked = Number(result?.[2] ?? 0) === 1;
      const timeToBlockExpireMs = Number(result?.[3] ?? 0);

      return {
        totalHits,
        timeToExpire: Math.max(1, Math.ceil(timeToExpireMs / 1000)),
        isBlocked,
        timeToBlockExpire: isBlocked ? Math.max(1, Math.ceil(timeToBlockExpireMs / 1000)) : 0,
      };
    } catch (err: any) {
      this.logger.warn(`Redis throttler fallback active: ${err?.message || err}`);
      return this.incrementFallback(hitsKey, safeTtl, limit, safeBlockDuration);
    }
  }

  private incrementFallback(
    cacheKey: string,
    ttlMs: number,
    limit: number,
    blockDurationMs: number,
  ): ThrottlerStorageRecord {
    const now = Date.now();
    if (this.fallback.size >= this.MAX_FALLBACK_ENTRIES) {
      for (const [k, entry] of this.fallback.entries()) {
        if (entry.expiresAt <= now && entry.blockExpiresAt <= now) {
          this.fallback.delete(k);
        }
      }
      while (this.fallback.size >= this.MAX_FALLBACK_ENTRIES) {
        const oldestKey = this.fallback.keys().next().value;
        if (oldestKey === undefined) break;
        this.fallback.delete(oldestKey);
      }
    }

    let entry = this.fallback.get(cacheKey);
    if (!entry || (entry.expiresAt <= now && entry.blockExpiresAt <= now)) {
      entry = {
        hits: 0,
        expiresAt: now + ttlMs,
        blockExpiresAt: 0,
      };
    }

    if (entry.blockExpiresAt > now) {
      return {
        totalHits: entry.hits,
        timeToExpire: Math.max(1, Math.ceil((entry.expiresAt - now) / 1000)),
        isBlocked: true,
        timeToBlockExpire: Math.max(1, Math.ceil((entry.blockExpiresAt - now) / 1000)),
      };
    }

    if (entry.expiresAt <= now) {
      entry.hits = 0;
      entry.expiresAt = now + ttlMs;
    }

    entry.hits += 1;
    let isBlocked = false;
    let timeToBlockExpire = 0;

    if (entry.hits > limit) {
      entry.blockExpiresAt = now + blockDurationMs;
      isBlocked = true;
      timeToBlockExpire = Math.max(1, Math.ceil(blockDurationMs / 1000));
    }

    this.fallback.set(cacheKey, entry);

    return {
      totalHits: entry.hits,
      timeToExpire: Math.max(1, Math.ceil((entry.expiresAt - now) / 1000)),
      isBlocked,
      timeToBlockExpire,
    };
  }
}
