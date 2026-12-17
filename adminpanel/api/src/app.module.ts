import { Module } from '@nestjs/common';
import { ThrottlerGuard, ThrottlerModule } from '@nestjs/throttler';
import { LoggerModule } from 'nestjs-pino';
import { randomUUID } from 'crypto';
import Joi from 'joi';
import { ConfigModule } from '@nestjs/config';
import { AppController } from './app.controller.js';
import { AppService } from './app.service.js';
import { PrismaModule } from './prisma.module.js';
import { AuthModule } from './auth/auth.module.js';
import { APP_FILTER, APP_GUARD } from '@nestjs/core';
import { PrismaClientExceptionFilter } from './common/filters/prisma-client-exception.filter.js';
import { OrganizationsModule } from './organizations/organizations.module.js';
import { AdminModule } from './admin/admin.module.js';
import { BillingModule } from './billing/billing.module.js';
import { ProjectsModule } from './projects/projects.module.js';
import { TerminusModule } from '@nestjs/terminus';
import { HealthController } from './common/health.controller.js';
import { AllExceptionsFilter } from './common/filters/all-exceptions.filter.js';
import { REDIS_CLIENT, RedisModule } from './redis/redis.module.js';
import { RedisThrottlerStorage } from './redis/redis-throttler.storage.js';
import type { Redis } from 'ioredis';

@Module({
  imports: [
    ConfigModule.forRoot({
      isGlobal: true,
      validationSchema: Joi.object({
        NODE_ENV: Joi.string().valid('development', 'production', 'test').default('development'),
        PORT: Joi.number().default(3001),
        DATABASE_URL: Joi.string().required(),
        JWT_SECRET: Joi.when('NODE_ENV', {
          is: 'production',
          then: Joi.string().min(32).required(),
          otherwise: Joi.string().required(),
        }),
        JWT_ACCESS_SECRET: Joi.when('NODE_ENV', {
          is: 'production',
          then: Joi.string().min(32).required(),
          otherwise: Joi.string().optional(),
        }),
        JWT_REFRESH_SECRET: Joi.when('NODE_ENV', {
          is: 'production',
          then: Joi.string().min(32).required(),
          otherwise: Joi.string().optional(),
        }),
        JWT_EXPIRATION_TIME: Joi.string().default('15m'),
        JWT_ACCESS_EXPIRES_IN: Joi.string().default('15m'),
        JWT_REFRESH_EXPIRES_IN: Joi.string().default('7d'),
        FRONTEND_URL: Joi.string().required(),
        CORS_ORIGINS: Joi.string().allow('').optional(),
        REDIS_URL: Joi.string().allow('').optional(),
        REDIS_PASSWORD: Joi.string().allow('').optional(),
        TRIAL_HMAC_SECRET: Joi.when('NODE_ENV', {
          is: 'production',
          then: Joi.string().min(32).required(),
          otherwise: Joi.string().allow('').optional(),
        }),
        AADHAAR_ENCRYPTION_KEY: Joi.when('NODE_ENV', {
          is: 'production',
          then: Joi.string().min(32).required(),
          otherwise: Joi.string().allow('').optional(),
        }),
        RAZORPAY_KEY_ID: Joi.when('NODE_ENV', {
          is: 'production',
          then: Joi.string().min(1).required(),
          otherwise: Joi.string().allow('').optional(),
        }),
        RAZORPAY_KEY_SECRET: Joi.when('NODE_ENV', {
          is: 'production',
          then: Joi.string().min(1).required(),
          otherwise: Joi.string().allow('').optional(),
        }),
        RAZORPAY_WEBHOOK_SECRET: Joi.when('NODE_ENV', {
          is: 'production',
          then: Joi.string().min(1).required(),
          otherwise: Joi.string().allow('').optional(),
        }),
        ALLOW_TEST_OTP_BYPASS: Joi.when('NODE_ENV', {
          is: 'production',
          then: Joi.string().valid('false', '').optional(),
          otherwise: Joi.string().valid('true', 'false').allow('').optional(),
        }),
        TEST_OTP_PHONES: Joi.string().allow('').optional(),
        RESEND_API_KEY: Joi.when('NODE_ENV', {
          is: 'production',
          then: Joi.string().min(1).required(),
          otherwise: Joi.string().allow('').optional(),
        }),
        EMAIL_FROM: Joi.string().allow('').optional(),
        REQUIRE_STRICT_ENV: Joi.string().valid('true', 'false').allow('').optional(),
        DLT_USERNAME: Joi.when('NODE_ENV', {
          is: 'production',
          then: Joi.string().min(1).required(),
          otherwise: Joi.when('REQUIRE_STRICT_ENV', {
            is: 'true',
            then: Joi.string().min(1).required(),
            otherwise: Joi.string().allow('').optional(),
          }),
        }),
        DLT_APIKEY: Joi.when('NODE_ENV', {
          is: 'production',
          then: Joi.string().min(1).required(),
          otherwise: Joi.when('REQUIRE_STRICT_ENV', {
            is: 'true',
            then: Joi.string().min(1).required(),
            otherwise: Joi.string().allow('').optional(),
          }),
        }),
      }),
    }),
    PrismaModule,
    RedisModule,
    AuthModule,
    LoggerModule.forRoot({
      pinoHttp: {
        level: process.env.NODE_ENV !== 'production' ? 'debug' : 'info',
        transport: process.env.NODE_ENV !== 'production' ? { target: 'pino-pretty' } : undefined,
        redact: {
          paths: ['req.headers.authorization', 'req.headers.cookie', 'res.headers["set-cookie"]'],
          censor: '[REDACTED]',
        },
        genReqId: (req) => {
          const headerId = req.headers['x-request-id'];
          if (typeof headerId === 'string' && /^[a-zA-Z0-9._-]{1,64}$/.test(headerId)) {
            return headerId;
          }
          return randomUUID();
        },
      },
    }),
    ThrottlerModule.forRootAsync({
      imports: [RedisModule],
      inject: [REDIS_CLIENT],
      useFactory: (redis: Redis) => ({
        storage: new RedisThrottlerStorage(redis),
        throttlers: [
          {
            name: 'default',
            ttl: 60000,
            limit: process.env.NODE_ENV === 'production' ? 120 : 500,
          },
        ],
      }),
    }),
    OrganizationsModule,
    AdminModule,
    BillingModule,
    ProjectsModule,
    TerminusModule,
  ],
  controllers: [AppController, HealthController],
  providers: [
    AppService,
    {
      provide: APP_GUARD,
      useClass: ThrottlerGuard,
    },
    {
      provide: APP_FILTER,
      useClass: AllExceptionsFilter,
    },
    {
      provide: APP_FILTER,
      useClass: PrismaClientExceptionFilter,
    },
  ],
})
export class AppModule {}
