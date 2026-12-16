import { Module, Global, Logger } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { Redis } from 'ioredis';

export const REDIS_CLIENT = 'REDIS_CLIENT';

@Global()
@Module({
  providers: [
    {
      provide: REDIS_CLIENT,
      useFactory: (configService: ConfigService) => {
        const logger = new Logger('RedisClient');
        const redisUrl = configService.get<string>('REDIS_URL', 'redis://localhost:6379');
        const redisPassword = configService.get<string>('REDIS_PASSWORD');
        const redactedUrl = redisUrl.replace(/:\/\/([^:@]*):([^@]*)@/, '://$1:***@');
        const client = new Redis(redisUrl, {
          ...(redisPassword ? { password: redisPassword } : {}),
          maxRetriesPerRequest: 3,
          retryStrategy(times) {
            return Math.min(times * 100, 3000);
          },
          lazyConnect: false,
        });

        client.on('error', (err) => {
          logger.warn(`Redis connection error (${redactedUrl}): ${err.message}`);
        });

        client.on('connect', () => {
          logger.log(`Connected to Redis at ${redactedUrl}`);
        });

        return client;
      },
      inject: [ConfigService],
    },
  ],
  exports: [REDIS_CLIENT],
})
export class RedisModule {}
