import { Controller, Get, Inject, Optional } from '@nestjs/common';
import {
  HealthCheckService,
  PrismaHealthIndicator,
  HealthCheck,
  type HealthIndicatorFunction,
} from '@nestjs/terminus';
import { SkipThrottle } from '@nestjs/throttler';
import type { Redis } from 'ioredis';
import { PrismaService } from '../prisma.service.js';
import { REDIS_CLIENT } from '../redis/redis.module.js';

@Controller('health')
@SkipThrottle()
export class HealthController {
  constructor(
    private health: HealthCheckService,
    private prismaHealth: PrismaHealthIndicator,
    private prismaService: PrismaService,
    @Optional() @Inject(REDIS_CLIENT) private readonly redis?: Redis,
  ) {}

  @Get('live')
  checkLiveness() {
    // Process is alive
    return { status: 'ok' };
  }

  @Get('ready')
  @HealthCheck()
  checkReadiness() {
    const checks: HealthIndicatorFunction[] = [
      () => this.prismaHealth.pingCheck('database', this.prismaService),
    ];

    if (this.redis) {
      checks.push(async () => {
        let timer: ReturnType<typeof setTimeout> | undefined;
        try {
          const timeoutPromise = new Promise<never>((_, reject) => {
            timer = setTimeout(() => reject(new Error('Redis ping timed out')), 2000);
          });
          const res = await Promise.race([this.redis!.ping(), timeoutPromise]);
          if (res !== 'PONG') {
            return {
              redis: {
                status: 'down' as const,
                message: `Unexpected Redis ping response: ${String(res)}`,
              },
            };
          }
          return { redis: { status: 'up' as const } };
        } catch (err) {
          return {
            redis: {
              status: 'down' as const,
              message: err instanceof Error ? err.message : 'Redis unavailable',
            },
          };
        } finally {
          if (timer) clearTimeout(timer);
        }
      });
    }

    return this.health.check(checks);
  }
}
