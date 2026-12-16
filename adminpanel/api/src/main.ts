import { NestFactory } from '@nestjs/core';
import { NestExpressApplication } from '@nestjs/platform-express';
import { ValidationPipe, VersioningType } from '@nestjs/common';
import { AppModule } from './app.module.js';
import { Logger } from 'nestjs-pino';
import helmet from 'helmet';
import * as express from 'express';

function buildAllowedOrigins(): Set<string> {
  const origins = new Set<string>([
    'https://mandapbuilder.vardaansmartsolutions.com',
  ]);

  if (process.env.FRONTEND_URL) {
    origins.add(process.env.FRONTEND_URL.trim().replace(/\/$/, ''));
  }

  if (process.env.CORS_ORIGINS) {
    for (const raw of process.env.CORS_ORIGINS.split(',')) {
      const trimmed = raw.trim().replace(/\/$/, '');
      if (trimmed) origins.add(trimmed);
    }
  }

  return origins;
}

async function bootstrap() {
  const app = await NestFactory.create<NestExpressApplication>(AppModule, {
    bufferLogs: true,
    rawBody: true,
    bodyParser: false,
  });

  app.useLogger(app.get(Logger));
  app.enableShutdownHooks();

  // Trust immediate reverse proxy (Nginx) so req.ip & rate limiting use real client IPs
  app.set('trust proxy', 1);

  // Global Prefix & Versioning
  app.setGlobalPrefix('api', {
    exclude: ['/'],
  });
  app.enableVersioning({
    type: VersioningType.URI,
    defaultVersion: '1',
  });

  // Security Headers
  app.use(helmet());

  // Global Validation Pipe
  app.useGlobalPipes(new ValidationPipe({
    whitelist: true,
    transform: true,
    forbidNonWhitelisted: true,
  }));

  // Payload Limits: allow up to 6mb strictly for project layout persistence; cap all other routes at 512kb
  app.use('/api/v1/organizations', express.json({ limit: '6mb' }));
  app.useBodyParser('json', { limit: '512kb' });
  app.useBodyParser('urlencoded', { limit: '512kb', extended: true });

  // Explicit CORS Allowlist (native mobile / SSR requests have no Origin header)
  const allowedOrigins = buildAllowedOrigins();
  const isProduction = process.env.NODE_ENV === 'production';

  app.enableCors({
    origin: (origin, callback) => {
      if (!origin) {
        return callback(null, true);
      }
      const normalized = origin.replace(/\/$/, '');
      if (allowedOrigins.has(normalized)) {
        return callback(null, true);
      }
      if (!isProduction && /^https?:\/\/(localhost|127\.0\.0\.1)(:\d+)?$/.test(normalized)) {
        return callback(null, true);
      }
      return callback(new Error(`Origin ${origin} not allowed by CORS`), false);
    },
    credentials: true,
  });

  const server = await app.listen(process.env.PORT ?? 3001, '0.0.0.0');
  server.requestTimeout = 30000;
  server.headersTimeout = 10000;
  server.keepAliveTimeout = 5000;
}
bootstrap();
