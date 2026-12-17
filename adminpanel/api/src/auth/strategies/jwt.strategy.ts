import { ExtractJwt, Strategy } from 'passport-jwt';
import { PassportStrategy } from '@nestjs/passport';
import { Inject, Injectable, Logger, Optional, UnauthorizedException } from '@nestjs/common';
import { PrismaService } from '../../prisma.service.js';
import { TokenPayload } from '../auth.service.js';
import { UserStatus } from '@prisma/client';
import { REDIS_CLIENT } from '../../redis/redis.module.js';
import type { Redis } from 'ioredis';
import { localRevocationFallback } from '../token-revocation.store.js';

@Injectable()
export class JwtStrategy extends PassportStrategy(Strategy) {
  private readonly logger = new Logger(JwtStrategy.name);

  constructor(
    private prisma: PrismaService,
    @Optional() @Inject(REDIS_CLIENT) private readonly redis?: Redis,
  ) {
    super({
      jwtFromRequest: ExtractJwt.fromAuthHeaderAsBearerToken(),
      ignoreExpiration: false,
      secretOrKey: process.env.JWT_ACCESS_SECRET!,
      algorithms: ['HS256'],
    });
  }

  async validate(payload: TokenPayload) {
    if (localRevocationFallback.isJtiRevoked(payload.jti)) {
      throw new UnauthorizedException('Token has been revoked.');
    }

    const localCutoffSec = localRevocationFallback.getUserRevokedBeforeSec(payload.sub);
    if (
      localCutoffSec !== null &&
      typeof payload.iat === 'number' &&
      payload.iat <= localCutoffSec
    ) {
      throw new UnauthorizedException('Session invalidated. Please log in again.');
    }

    if (this.redis) {
      let revokedJti: string | null = null;
      let revokedBeforeRaw: string | null = null;

      try {
        [revokedJti, revokedBeforeRaw] = await Promise.all([
          payload.jti ? this.redis.get(`revoked_jti:${payload.jti}`) : Promise.resolve(null),
          this.redis.get(`user_tokens_revoked_before:${payload.sub}`),
        ]);
      } catch (err: any) {
        this.logger.warn(`Redis revocation check fell back to local cache: ${err?.message ?? err}`);
      }

      if (revokedJti) {
        throw new UnauthorizedException('Token has been revoked.');
      }

      if (revokedBeforeRaw && typeof payload.iat === 'number') {
        const revokedBeforeSec = Number.parseInt(revokedBeforeRaw, 10);
        if (Number.isFinite(revokedBeforeSec) && payload.iat <= revokedBeforeSec) {
          throw new UnauthorizedException('Session invalidated. Please log in again.');
        }
      }
    }

    const user = await this.prisma.user.findUnique({
      where: { id: payload.sub },
    });

    if (!user || user.status !== UserStatus.ACTIVE) {
      throw new UnauthorizedException('User is inactive or deleted.');
    }

    // We do NOT attach organizations/permissions to the JWT payload directly.
    // Downstream guards will fetch fresh authorization state using this user ID.
    return user; 
  }
}
