import { Injectable, Inject, Optional, UnauthorizedException, BadRequestException, ConflictException, ForbiddenException, HttpException, HttpStatus } from '@nestjs/common';
import { PrismaService } from '../prisma.service.js';
import { JwtService } from '@nestjs/jwt';
import { RegisterDto } from './dto/register.dto.js';
import { LoginDto } from './dto/login.dto.js';
import { RefreshDto } from './dto/refresh.dto.js';
import * as argon2 from 'argon2';
import * as crypto from 'crypto';
import { UserStatus, VerificationChannel, VerificationPurpose, VerificationStatus } from '@prisma/client';
import { normalizePhone } from '../utils/phone.util.js';
import { encryptAadhaar } from '../utils/aadhaar-crypto.util.js';
import { OtpService } from './otp.service.js';
import { REDIS_CLIENT } from '../redis/redis.module.js';
import type { Redis } from 'ioredis';
import { localRevocationFallback } from './token-revocation.store.js';

export interface TokenPayload {
  sub: string;
  jti?: string;
  iat?: number;
  exp?: number;
}

const DUMMY_ARGON2_HASH =
  '$argon2id$v=19$m=65536,t=3,p=4$c29tZXNhbHR2YWx1ZTEyMw$AAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAA';

const MAX_LOGIN_FAILURES = 10;
const LOGIN_LOCK_WINDOW_SECONDS = 15 * 60;
const MAX_FALLBACK_LOCK_ENTRIES = 5000;

@Injectable()
export class AuthService {
  private readonly loginFailFallback = new Map<string, { count: number; expiresAt: number }>();

  constructor(
    private prisma: PrismaService,
    private jwtService: JwtService,
    private otpService: OtpService,
    @Optional() @Inject(REDIS_CLIENT) private readonly redis?: Redis,
  ) {}

  private async ensureNotLocked(identifier: string): Promise<void> {
    const key = `login_fail:${identifier}`;
    let failures = 0;

    if (this.redis) {
      try {
        const raw = await this.redis.get(key);
        failures = raw ? Number.parseInt(raw, 10) || 0 : 0;
      } catch {
        const local = this.loginFailFallback.get(key);
        failures = local && local.expiresAt > Date.now() ? local.count : 0;
      }
    } else {
      const local = this.loginFailFallback.get(key);
      failures = local && local.expiresAt > Date.now() ? local.count : 0;
    }

    if (failures >= MAX_LOGIN_FAILURES) {
      throw new HttpException(
        'Too many failed login attempts for this account. Please try again in 15 minutes.',
        HttpStatus.TOO_MANY_REQUESTS,
      );
    }
  }

  private async recordFailedLogin(identifier: string): Promise<void> {
    const key = `login_fail:${identifier}`;
    if (this.redis) {
      try {
        const count = await this.redis.incr(key);
        if (count === 1) {
          await this.redis.expire(key, LOGIN_LOCK_WINDOW_SECONDS);
        }
        return;
      } catch {
        // Fall through to bounded in-memory tracking
      }
    }

    const now = Date.now();
    if (this.loginFailFallback.size >= MAX_FALLBACK_LOCK_ENTRIES) {
      for (const [k, entry] of this.loginFailFallback.entries()) {
        if (entry.expiresAt <= now) this.loginFailFallback.delete(k);
      }
      if (this.loginFailFallback.size >= MAX_FALLBACK_LOCK_ENTRIES) {
        const oldest = this.loginFailFallback.keys().next().value;
        if (oldest !== undefined) this.loginFailFallback.delete(oldest);
      }
    }

    const existing = this.loginFailFallback.get(key);
    if (!existing || existing.expiresAt <= now) {
      this.loginFailFallback.set(key, {
        count: 1,
        expiresAt: now + LOGIN_LOCK_WINDOW_SECONDS * 1000,
      });
    } else {
      existing.count += 1;
      this.loginFailFallback.set(key, existing);
    }
  }

  private async clearFailedLogins(identifier: string): Promise<void> {
    const key = `login_fail:${identifier}`;
    this.loginFailFallback.delete(key);
    if (this.redis) {
      try {
        await this.redis.del(key);
      } catch {
        // Ignore Redis error on cleanup
      }
    }
  }

  async register(dto: RegisterDto) {
    const email = dto.email?.trim() ? dto.email.trim().toLowerCase() : undefined;
    const firstName = dto.firstName?.trim() ? dto.firstName.trim() : undefined;
    const lastName = dto.lastName?.trim() ? dto.lastName.trim() : undefined;
    const phone = normalizePhone(dto.phone!);

    if (email) {
      const existingEmail = await this.prisma.user.findUnique({ where: { email } });
      if (existingEmail) {
        throw new BadRequestException('Email already in use.');
      }
    }

    const existingPhone = await this.prisma.user.findUnique({ where: { phone } });
    if (existingPhone) {
      throw new BadRequestException('Phone number already in use.');
    }

    const passwordHash = await argon2.hash(dto.password);
    
    const user = await this.prisma.$transaction(async (tx) => {
      const u = await tx.user.create({
        data: {
          email,
          passwordHash,
          firstName,
          lastName,
          phone,
          gender: dto.gender,
          aadhaarNumber: encryptAadhaar(dto.aadhaarNumber),
          aadhaarFrontUrl: dto.aadhaarFrontUrl,
          aadhaarBackUrl: dto.aadhaarBackUrl,
        },
      });

      const orgName = email ? `${email.split('@')[0]}'s Workspace` : `Workspace ${u.id.substring(0, 8)}`;
      const org = await tx.organization.create({
        data: {
          name: orgName,
          slug: crypto.randomUUID(), // unique slug
        }
      });

      await tx.organizationMember.create({
        data: {
          userId: u.id,
          organizationId: org.id,
          role: 'OWNER',
        }
      });

      return u;
    });

    // Dispatch verification codes on registration
    let challengeId: string | undefined;
    try {
      if (user.phone) {
        challengeId = await this.otpService.generateAndSendOtp(user.id, user.phone, user.firstName || 'Candidate', VerificationPurpose.REGISTRATION);
      }
      if (user.email) {
        await this.otpService.generateAndSendEmailCode(user.id, user.email, user.firstName || 'Candidate', VerificationPurpose.REGISTRATION);
      }
    } catch (_) {}

    return { 
      success: true, 
      challengeId,
      message: 'User registered successfully. Verification codes have been sent to your mobile number and email address.' 
    };
  }

  async login(dto: LoginDto) {
    let user;
    let identifier: string;

    if (dto.phone) {
      const phone = normalizePhone(dto.phone);
      identifier = `phone:${phone}`;
      await this.ensureNotLocked(identifier);
      user = await this.prisma.user.findUnique({ where: { phone } });
    } else if (dto.email) {
      const email = dto.email.trim().toLowerCase();
      identifier = `email:${email}`;
      await this.ensureNotLocked(identifier);
      user = await this.prisma.user.findUnique({ where: { email } });
    } else {
      throw new BadRequestException('Provide phone or email to login.');
    }

    if (!user || user.status !== UserStatus.ACTIVE) {
      await argon2.verify(DUMMY_ARGON2_HASH, dto.password).catch(() => false);
      await this.recordFailedLogin(identifier);
      // Do not reveal whether account exists vs bad password/status
      throw new UnauthorizedException('Invalid credentials.');
    }

    const passwordMatches = await argon2.verify(user.passwordHash, dto.password);
    if (!passwordMatches) {
      await this.recordFailedLogin(identifier);
      throw new UnauthorizedException('Invalid credentials.');
    }

    await this.clearFailedLogins(identifier);

    if (user.phone) {
      // Phone OTP challenge via DLT
      const challengeId = await this.otpService.generateAndSendOtp(
        user.id,
        user.phone,
        user.firstName || 'Candidate',
        VerificationPurpose.LOGIN,
      );

      // If user also has email, send login notification/verification code
      if (user.email) {
        await this.otpService.generateAndSendEmailCode(
          user.id,
          user.email,
          user.firstName || 'Candidate',
          VerificationPurpose.LOGIN,
        ).catch(() => {});
      }

      return { 
        otpRequired: true, 
        challengeId,
        phone: user.phone,
        email: user.email ?? null,
      };
    } else {
      // Existing email-only users
      await this.prisma.user.update({
        where: { id: user.id },
        data: { lastLoginAt: new Date() },
      });
      return this.generateAuthResponse(user.id);
    }
  }

  async verifyLoginOtp(challengeId: string, otp: string) {
    const userId = await this.otpService.verifyOtp(challengeId, otp, VerificationPurpose.LOGIN);

    const user = await this.prisma.user.findUnique({ where: { id: userId } });
    if (!user || user.status !== UserStatus.ACTIVE) {
      throw new UnauthorizedException('User account is inactive.');
    }

    await this.prisma.user.update({
      where: { id: userId },
      data: {
        lastLoginAt: new Date(),
        mobileVerifiedAt: new Date(),
      },
    });

    return this.generateAuthResponse(userId);
  }

  async refresh(dto: RefreshDto) {
    let payload: TokenPayload;
    try {
      payload = this.jwtService.verify(dto.refreshToken, {
        secret: process.env.JWT_REFRESH_SECRET,
        algorithms: ['HS256'],
      });
    } catch {
      throw new UnauthorizedException('Invalid refresh token.');
    }

    const userId = payload.sub;
    const tokenHash = this.hashString(dto.refreshToken);

    const txResult = await this.prisma.$transaction(async (tx) => {
      const found = await tx.refreshSession.findUnique({
        where: { tokenHash },
      });

      if (!found) {
        throw new UnauthorizedException('Invalid refresh token.');
      }

      if (found.revokedAt) {
        // Return sentinel so family revocation runs OUTSIDE the aborted transaction.
        return { reuseDetected: true as const, familyId: found.familyId, userId: found.userId };
      }

      if (found.expiresAt < new Date()) {
        throw new UnauthorizedException('Refresh token expired.');
      }

      const claimed = await tx.refreshSession.updateMany({
        where: { id: found.id, revokedAt: null },
        data: { revokedAt: new Date() },
      });

      if (claimed.count === 0) {
        return { reuseDetected: true as const, familyId: found.familyId, userId: found.userId };
      }

      const user = await tx.user.findUnique({ where: { id: userId } });
      if (!user || user.status !== UserStatus.ACTIVE) {
        throw new UnauthorizedException('User account is inactive.');
      }

      return { reuseDetected: false as const, session: found };
    });

    if (txResult.reuseDetected) {
      await this.prisma.refreshSession.updateMany({
        where: { familyId: txResult.familyId, revokedAt: null },
        data: { revokedAt: new Date() },
      });
      await this.revokeAllUserAccessTokens(txResult.userId);
      throw new UnauthorizedException('Token reuse detected. All sessions revoked.');
    }

    // Generate new tokens and link to same family
    return this.generateAuthResponse(userId, txResult.session.familyId);
  }

  async logout(refreshToken: string, accessToken?: string) {
    if (refreshToken) {
      const tokenHash = this.hashString(refreshToken);
      await this.prisma.refreshSession.updateMany({
        where: { tokenHash, revokedAt: null },
        data: { revokedAt: new Date() },
      });
    }

    await this.revokeAccessToken(accessToken);
  }

  async revokeAccessToken(accessToken?: string): Promise<void> {
    if (!accessToken) return;
    try {
      const payload = this.jwtService.verify<TokenPayload>(accessToken, {
        secret: process.env.JWT_ACCESS_SECRET,
        algorithms: ['HS256'],
      });
      if (payload?.jti && typeof payload.exp === 'number') {
        const ttl = Math.ceil(payload.exp - Date.now() / 1000);
        if (ttl > 0) {
          localRevocationFallback.markJtiRevoked(payload.jti, ttl);
          if (this.redis) {
            await this.redis.set(`revoked_jti:${payload.jti}`, '1', 'EX', ttl);
          }
        }
      }
    } catch {
      // Expired or invalid access token does not need blocklisting
    }
  }

  async revokeAllUserAccessTokens(userId: string): Promise<void> {
    if (!userId) return;
    const cutoffSec = Math.floor(Date.now() / 1000);
    localRevocationFallback.markUserTokensRevokedBefore(userId, cutoffSec, 86400);
    if (!this.redis) return;
    try {
      // Access tokens live up to 15m (default); retain cutoff for 24h to cover custom expiries.
      await this.redis.set(
        `user_tokens_revoked_before:${userId}`,
        String(cutoffSec),
        'EX',
        86400,
      );
    } catch {
      // Best-effort revocation cache update (local fallback already recorded)
    }
  }

  private async generateAuthResponse(userId: string, familyId?: string) {
    const accessPayload: TokenPayload = { sub: userId, jti: crypto.randomUUID() };
    const accessToken = this.jwtService.sign(accessPayload, {
      secret: process.env.JWT_ACCESS_SECRET,
      expiresIn: process.env.JWT_ACCESS_EXPIRES_IN || '15m',
      algorithm: 'HS256',
    } as any);

    const refreshToken = this.jwtService.sign(
      { sub: userId, jti: crypto.randomUUID() },
      {
        secret: process.env.JWT_REFRESH_SECRET,
        expiresIn: process.env.JWT_REFRESH_EXPIRES_IN || '7d',
        algorithm: 'HS256',
      } as any,
    );

    const tokenHash = this.hashString(refreshToken);
    const newFamilyId = familyId || crypto.randomUUID();

    const decodedRefresh = this.jwtService.decode(refreshToken) as { exp?: number } | null;
    const expiresAt = decodedRefresh?.exp
      ? new Date(decodedRefresh.exp * 1000)
      : new Date(Date.now() + 7 * 24 * 60 * 60 * 1000);

    await this.prisma.refreshSession.create({
      data: {
        userId,
        tokenHash,
        familyId: newFamilyId,
        expiresAt,
      },
    });

    return {
      accessToken,
      refreshToken,
    };
  }

  private hashString(data: string): string {
    return crypto.createHash('sha256').update(data).digest('hex');
  }

  // --- Verification Services ---

  async verifyEmail(userId: string, token: string) {
    await this.otpService.verifyEmailCode(userId, token);
    await this.prisma.user.update({
      where: { id: userId },
      data: { emailVerifiedAt: new Date() },
    });
    return { success: true, message: 'Email verified successfully.' };
  }

  async sendEmailVerificationCode(userId: string) {
    const user = await this.prisma.user.findUnique({ where: { id: userId } });
    if (!user || !user.email) {
      throw new BadRequestException('User does not have an email registered.');
    }
    const challengeId = await this.otpService.generateAndSendEmailCode(
      user.id,
      user.email,
      user.firstName || 'Candidate',
      VerificationPurpose.REGISTRATION,
    );
    return { success: true, message: 'Verification code sent to email.', challengeId };
  }

  async sendOtp(userId: string, phone: string) {
    const cleanPhone = normalizePhone(phone);
    const user = await this.prisma.user.findUnique({ where: { id: userId } });
    if (!user) throw new BadRequestException('User not found.');

    // Check uniqueness without mutating user.phone until OTP is actually verified
    if (user.phone !== cleanPhone) {
      const existingWithPhone = await this.prisma.user.findUnique({ where: { phone: cleanPhone } });
      if (existingWithPhone && existingWithPhone.id !== userId) {
        throw new ConflictException('This phone number is already associated with another account.');
      }
      await this.prisma.verificationLog.updateMany({
        where: {
          userId,
          channel: VerificationChannel.SMS,
          status: VerificationStatus.PENDING,
        },
        data: { status: VerificationStatus.EXPIRED },
      });
    }

    const challengeId = await this.otpService.generateAndSendOtp(
      user.id,
      cleanPhone,
      user.firstName || 'Candidate',
      VerificationPurpose.REGISTRATION,
    );

    return { success: true, message: 'OTP sent to mobile successfully via DLT.', challengeId };
  }

  async verifyOtp(userId: string, phone: string, code: string) {
    const cleanPhone = normalizePhone(phone);
    const user = await this.prisma.user.findUnique({ where: { id: userId } });
    if (!user) {
      throw new BadRequestException('User not found.');
    }

    // Verify against cleanPhone on PENDING VerificationLog before applying any phone change
    await this.otpService.verifyMobileCode(userId, cleanPhone, code);

    if (user.phone !== cleanPhone) {
      const existingWithPhone = await this.prisma.user.findUnique({ where: { phone: cleanPhone } });
      if (existingWithPhone && existingWithPhone.id !== userId) {
        throw new ConflictException('This phone number is already associated with another account.');
      }
    }

    await this.prisma.user.update({
      where: { id: userId },
      data: {
        phone: cleanPhone,
        mobileVerifiedAt: new Date(),
      },
    });
    return { success: true, message: 'Mobile verified successfully.' };
  }

  async verifyIdentity(userId: string, identityReference: string) {
    if (
      process.env.NODE_ENV === 'production' &&
      process.env.ALLOW_MOCK_IDENTITY_VERIFY !== 'true'
    ) {
      throw new ForbiddenException(
        'Identity verification provider is not configured for production.',
      );
    }
    await this.prisma.user.update({
      where: { id: userId },
      data: { identityVerifiedAt: new Date() },
    });
    return { success: true, identityReference };
  }

  // --- Password Reset & Phone Check ---

  async checkPhone(phone: string) {
    if (!phone) return { registered: false };
    const cleanPhone = normalizePhone(phone);
    const user = await this.prisma.user.findUnique({ where: { phone: cleanPhone } });
    return { registered: !!user };
  }

  async forgotPasswordSendOtp(phone: string) {
    const cleanPhone = normalizePhone(phone);
    const user = await this.prisma.user.findUnique({ where: { phone: cleanPhone } });
    if (!user || user.status !== UserStatus.ACTIVE) {
      throw new BadRequestException(
        'Unable to send OTP for this phone number. Please verify the number or contact support.',
      );
    }

    const challengeId = await this.otpService.generateAndSendOtp(
      user.id,
      cleanPhone,
      user.firstName || 'Candidate',
      VerificationPurpose.PASSWORD_RESET,
    );

    return {
      success: true,
      challengeId,
      phone: cleanPhone,
      message: 'OTP sent to your registered phone number.',
    };
  }

  async forgotPasswordVerifyOtp(challengeId: string, otp: string) {
    await this.otpService.verifyOtp(
      challengeId,
      otp,
      VerificationPurpose.PASSWORD_RESET,
      false,
    );
    return { success: true };
  }

  async forgotPasswordReset(challengeId: string, otp: string, newPassword: string) {
    if (!newPassword || newPassword.length < 8) {
      throw new BadRequestException('Password must be at least 8 characters long.');
    }

    const userId = await this.otpService.verifyOtp(
      challengeId,
      otp,
      VerificationPurpose.PASSWORD_RESET,
    );
    const passwordHash = await argon2.hash(newPassword);

    await this.prisma.user.update({
      where: { id: userId },
      data: { passwordHash },
    });

    // Invalidate old sessions
    await this.prisma.refreshSession.updateMany({
      where: { userId, revokedAt: null },
      data: { revokedAt: new Date() },
    });
    await this.revokeAllUserAccessTokens(userId);

    return {
      success: true,
      message: 'Password reset successfully. You can now login with your new password.',
    };
  }

  async submitAccountDeletionRequest(
    identifier: string,
    reason: string | undefined,
    ipAddress: string | undefined,
    userAgent: string | undefined,
  ) {
    const cleanIdentifier = identifier.trim().toLowerCase();
    const cleanReason = reason?.trim() || null;

    await this.prisma.auditLog.create({
      data: {
        action: 'ACCOUNT_DELETION_REQUESTED',
        resourceType: 'User',
        metadata: {
          identifier: cleanIdentifier,
          reason: cleanReason,
          requestedAt: new Date().toISOString(),
        },
        ipAddress: ipAddress || null,
        userAgent: userAgent ? userAgent.slice(0, 255) : null,
      },
    });

    return {
      success: true,
      message: 'Account deletion request logged. Our team will verify and complete your data removal within 7 business days.',
    };
  }
}
