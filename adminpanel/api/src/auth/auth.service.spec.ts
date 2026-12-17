import { Test, TestingModule } from '@nestjs/testing';
import { AuthService } from './auth.service.js';
import { PrismaService } from '../prisma.service.js';
import { JwtService } from '@nestjs/jwt';
import { OtpService } from './otp.service.js';
import { UserStatus } from '@prisma/client';
import * as argon2 from 'argon2';
import { HttpException, UnauthorizedException } from '@nestjs/common';
import { REDIS_CLIENT } from '../redis/redis.module.js';
import { vi } from 'vitest';

vi.mock('argon2', () => ({
  verify: vi.fn(),
  hash: vi.fn(),
}));

describe('AuthService', () => {
  let service: AuthService;
  let prisma: PrismaService;
  let otpService: OtpService;

  const mockPrisma = {
    user: {
      findUnique: vi.fn(),
      update: vi.fn(),
    },
    refreshSession: {
      create: vi.fn(),
      findUnique: vi.fn(),
      updateMany: vi.fn(),
    },
    $transaction: vi.fn(),
  };

  const mockJwt = {
    sign: vi.fn(),
    verify: vi.fn(),
    decode: vi.fn(),
  };

  const mockOtp = {
    generateAndSendOtp: vi.fn(),
    verifyOtp: vi.fn(),
  };

  beforeEach(async () => {
    const module: TestingModule = await Test.createTestingModule({
      providers: [
        AuthService,
        { provide: PrismaService, useValue: mockPrisma },
        { provide: JwtService, useValue: mockJwt },
        { provide: OtpService, useValue: mockOtp },
      ],
    }).compile();

    service = module.get<AuthService>(AuthService);
    prisma = module.get<PrismaService>(PrismaService);
    otpService = module.get<OtpService>(OtpService);
  });

  afterEach(() => {
    vi.clearAllMocks();
  });

  describe('login', () => {
    it('should trigger OTP challenge for valid phone and password', async () => {
      const mockUser = { id: 'u1', phone: '+14155552671', passwordHash: 'hash', status: UserStatus.ACTIVE };
      mockPrisma.user.findUnique.mockResolvedValue(mockUser);
      (argon2.verify as any).mockResolvedValue(true);
      mockOtp.generateAndSendOtp.mockResolvedValue('challenge_123');

      const result = await service.login({ phone: '+14155552671', password: 'password123' });

      expect(result).toEqual({
        otpRequired: true,
        challengeId: 'challenge_123',
        phone: '+14155552671',
        email: null,
      });
      expect(otpService.generateAndSendOtp).toHaveBeenCalledWith('u1', '+14155552671', 'Candidate', 'LOGIN');
    });

    it('should give generic UnauthorizedException for wrong password', async () => {
      const mockUser = { id: 'u1', phone: '+14155552671', passwordHash: 'hash', status: UserStatus.ACTIVE };
      mockPrisma.user.findUnique.mockResolvedValue(mockUser);
      (argon2.verify as any).mockResolvedValue(false);

      await expect(service.login({ phone: '+14155552671', password: 'wrong' }))
        .rejects.toThrow(UnauthorizedException);
        
      expect(otpService.generateAndSendOtp).not.toHaveBeenCalled();
    });

    it('should give generic UnauthorizedException for unknown phone (no account enumeration)', async () => {
      mockPrisma.user.findUnique.mockResolvedValue(null);

      // E.164 compliant but unknown phone
      await expect(service.login({ phone: '+14155552672', password: 'password' }))
        .rejects.toThrow(UnauthorizedException);
    });

    it('should give generic UnauthorizedException for INACTIVE user', async () => {
      const mockUser = { id: 'u1', phone: '+14155552671', passwordHash: 'hash', status: UserStatus.INACTIVE };
      mockPrisma.user.findUnique.mockResolvedValue(mockUser);

      await expect(service.login({ phone: '+14155552671', password: 'password' }))
        .rejects.toThrow(UnauthorizedException);
    });
    it('should lock account login after 10 consecutive failed password attempts', async () => {
      const mockRedis = {
        get: vi.fn().mockResolvedValue('10'),
        incr: vi.fn(),
        expire: vi.fn(),
        del: vi.fn(),
      };

      const module: TestingModule = await Test.createTestingModule({
        providers: [
          AuthService,
          { provide: PrismaService, useValue: mockPrisma },
          { provide: JwtService, useValue: mockJwt },
          { provide: OtpService, useValue: mockOtp },
          { provide: REDIS_CLIENT, useValue: mockRedis },
        ],
      }).compile();

      const lockedService = module.get<AuthService>(AuthService);
      await expect(
        lockedService.login({ phone: '+14155552671', password: 'wrong' }),
      ).rejects.toThrow(HttpException);
      expect(mockPrisma.user.findUnique).not.toHaveBeenCalled();
    });
  });

  describe('verifyLoginOtp', () => {
    it('should return tokens on valid OTP', async () => {
      mockOtp.verifyOtp.mockResolvedValue('u1');
      const mockUser = { id: 'u1', phone: '+14155552671', email: 'test@test.com', status: UserStatus.ACTIVE };
      mockPrisma.user.findUnique.mockResolvedValue(mockUser);
      mockJwt.sign.mockReturnValue('token');

      const result = await service.verifyLoginOtp('challenge_123', '123456');

      expect(result).toHaveProperty('accessToken', 'token');
      expect(result).toHaveProperty('refreshToken', 'token');
      expect(otpService.verifyOtp).toHaveBeenCalledWith('challenge_123', '123456', 'LOGIN');
    });

    it('should reject login OTP if user is not ACTIVE', async () => {
      mockOtp.verifyOtp.mockResolvedValue('u1');
      mockPrisma.user.findUnique.mockResolvedValue({
        id: 'u1',
        phone: '+14155552671',
        status: UserStatus.SUSPENDED,
      });

      await expect(service.verifyLoginOtp('challenge_123', '123456')).rejects.toThrow(
        UnauthorizedException,
      );
    });
  });

  describe('refresh & revocation', () => {
    it('should revoke entire token family outside transaction and invalidate user access tokens on reuse detection', async () => {
      const mockRedis = {
        get: vi.fn(),
        set: vi.fn().mockResolvedValue('OK'),
        incr: vi.fn(),
        expire: vi.fn(),
        del: vi.fn(),
      };

      const module: TestingModule = await Test.createTestingModule({
        providers: [
          AuthService,
          { provide: PrismaService, useValue: mockPrisma },
          { provide: JwtService, useValue: mockJwt },
          { provide: OtpService, useValue: mockOtp },
          { provide: REDIS_CLIENT, useValue: mockRedis },
        ],
      }).compile();

      const authWithRedis = module.get<AuthService>(AuthService);
      mockJwt.verify.mockReturnValue({ sub: 'u1', jti: 'jti-1' });
      const txUpdateMany = vi.fn();
      mockPrisma.$transaction.mockImplementation(async (cb: any) =>
        cb({
          refreshSession: {
            findUnique: vi.fn().mockResolvedValue({
              id: 's1',
              userId: 'u1',
              familyId: 'fam-1',
              revokedAt: new Date(),
              expiresAt: new Date(Date.now() + 60_000),
            }),
            updateMany: txUpdateMany,
          },
          user: { findUnique: vi.fn() },
        }),
      );
      mockPrisma.refreshSession.updateMany.mockResolvedValue({ count: 2 });

      await expect(authWithRedis.refresh({ refreshToken: 'replayed-token' })).rejects.toThrow(
        UnauthorizedException,
      );

      // Must NOT mutate inside the throwing transaction (which would roll back)
      expect(txUpdateMany).not.toHaveBeenCalled();
      expect(mockPrisma.refreshSession.updateMany).toHaveBeenCalledWith({
        where: { familyId: 'fam-1', revokedAt: null },
        data: { revokedAt: expect.any(Date) },
      });
      expect(mockRedis.set).toHaveBeenCalledWith(
        'user_tokens_revoked_before:u1',
        expect.any(String),
        'EX',
        86400,
      );
    });

    it('should blocklist access token jti on logout', async () => {
      const mockRedis = {
        get: vi.fn(),
        set: vi.fn().mockResolvedValue('OK'),
        incr: vi.fn(),
        expire: vi.fn(),
        del: vi.fn(),
      };

      const module: TestingModule = await Test.createTestingModule({
        providers: [
          AuthService,
          { provide: PrismaService, useValue: mockPrisma },
          { provide: JwtService, useValue: mockJwt },
          { provide: OtpService, useValue: mockOtp },
          { provide: REDIS_CLIENT, useValue: mockRedis },
        ],
      }).compile();

      const authWithRedis = module.get<AuthService>(AuthService);
      mockPrisma.refreshSession.updateMany.mockResolvedValue({ count: 1 });
      mockJwt.verify.mockReturnValue({
        sub: 'u1',
        jti: 'access-jti-1',
        exp: Math.floor(Date.now() / 1000) + 300,
      });

      await authWithRedis.logout('refresh-tok', 'access-tok');

      expect(mockRedis.set).toHaveBeenCalledWith(
        'revoked_jti:access-jti-1',
        '1',
        'EX',
        expect.any(Number),
      );
    });
  });
});
