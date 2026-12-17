import { Test, TestingModule } from '@nestjs/testing';
import { OtpService } from './otp.service.js';
import { REDIS_CLIENT } from '../redis/redis.module.js';
import { EmailVerificationProvider } from './email/email-verification.provider.js';
import { PrismaService } from '../prisma.service.js';
import { UnauthorizedException, HttpException } from '@nestjs/common';
import * as argon2 from 'argon2';
import { VerificationChannel, VerificationPurpose, VerificationStatus } from '@prisma/client';
import { vi } from 'vitest';

vi.mock('argon2', () => ({
  hash: vi.fn(),
  verify: vi.fn(),
}));

describe('OtpService', () => {
  let service: OtpService;
  let mockRedis: any;
  let mockSms: any;
  let mockPrisma: any;

  beforeEach(async () => {
    mockRedis = {
      set: vi.fn(),
      get: vi.fn(),
      del: vi.fn(),
    };

    mockSms = {
      sendSms: vi.fn(),
      sendOtpSms: vi.fn().mockResolvedValue({ success: true, messageId: 'msg_1' }),
    };

    const mockEmail = {
      sendVerificationEmail: vi.fn().mockResolvedValue({ success: true, messageId: 'email_1' }),
    };

    mockPrisma = {
      verificationLog: {
        create: vi.fn().mockResolvedValue({ id: 'v1' }),
        update: vi.fn().mockResolvedValue({ id: 'v1' }),
        updateMany: vi.fn().mockResolvedValue({ count: 1 }),
        findUnique: vi.fn(),
        findFirst: vi.fn(),
      },
    };

    const module: TestingModule = await Test.createTestingModule({
      providers: [
        OtpService,
        { provide: REDIS_CLIENT, useValue: mockRedis },
        { provide: 'SMS_PROVIDER', useValue: mockSms },
        { provide: EmailVerificationProvider, useValue: mockEmail },
        { provide: PrismaService, useValue: mockPrisma },
      ],
    }).compile();

    service = module.get<OtpService>(OtpService);
  });

  afterEach(() => {
    vi.clearAllMocks();
  });

  describe('generateAndSendOtp', () => {
    it('should generate OTP, hash it, store in redis with cooldown, and send SMS', async () => {
      (argon2.hash as any).mockResolvedValue('hashed_otp');

      const challengeId = await service.generateAndSendOtp('u1', '+14155552671');

      expect(challengeId).toBeDefined();
      expect(mockRedis.set).toHaveBeenCalledTimes(2);
      
      const setArgs = mockRedis.set.mock.calls[0];
      expect(setArgs[0]).toBe(`login_challenge:${challengeId}`);
      expect(setArgs[2]).toBe('EX');
      expect(setArgs[3]).toBe(300); // 5 mins TTL

      const cooldownArgs = mockRedis.set.mock.calls[1];
      expect(cooldownArgs[0]).toBe('otp_cooldown:sms:14155552671');
      expect(cooldownArgs[1]).toBe('1');
      expect(cooldownArgs[2]).toBe('EX');
      expect(cooldownArgs[3]).toBe(60); // 60s cooldown

      const storedData = JSON.parse(setArgs[1]);
      expect(storedData.userId).toBe('u1');
      expect(storedData.otpHash).toBe('hashed_otp');
      expect(storedData.attemptCount).toBe(0);

      expect(mockSms.sendOtpSms).toHaveBeenCalledTimes(1);
      expect(mockSms.sendOtpSms.mock.calls[0][0]).toBe('+14155552671');
    });

    it('should throw HttpException 429 if cooldown is still active', async () => {
      mockRedis.get.mockResolvedValueOnce('1'); // Cooldown active

      await expect(service.generateAndSendOtp('u1', '+14155552671')).rejects.toThrow(
        /Please wait 60 seconds/,
      );
      expect(mockSms.sendOtpSms).not.toHaveBeenCalled();
    });
  });

  describe('verifyOtp', () => {
    const validData = {
      userId: 'u1',
      otpHash: 'hashed_otp',
      attemptCount: 0,
      createdAt: new Date().toISOString(),
      expiresAt: new Date(Date.now() + 300000).toISOString(),
    };

    it('should return userId on successful verification and clean up Redis key', async () => {
      mockRedis.get.mockResolvedValue(JSON.stringify(validData));
      (argon2.verify as any).mockResolvedValue(true);

      const userId = await service.verifyOtp('challenge_123', '123456');

      expect(userId).toBe('u1');
      expect(mockRedis.del).toHaveBeenCalledWith('login_challenge:challenge_123');
      expect(mockRedis.set).not.toHaveBeenCalled(); // doesn't update, just deletes
    });

    it('should throw UnauthorizedException if challenge not found or expired', async () => {
      mockRedis.get.mockResolvedValue(null);

      await expect(service.verifyOtp('challenge_123', '123456')).rejects.toThrow(UnauthorizedException);
    });

    it('should increment attemptCount and throw UnauthorizedException on wrong OTP', async () => {
      mockRedis.get.mockResolvedValue(JSON.stringify(validData));
      (argon2.verify as any).mockResolvedValue(false);

      await expect(service.verifyOtp('challenge_123', 'wrong')).rejects.toThrow(UnauthorizedException);

      // It should update the Redis key with attemptCount + 1
      expect(mockRedis.set).toHaveBeenCalledTimes(1);
      const setArgs = mockRedis.set.mock.calls[0];
      const updatedData = JSON.parse(setArgs[1]);
      expect(updatedData.attemptCount).toBe(1);
    });

    it('should throw HttpException 429 if attemptCount is already at max', async () => {
      mockRedis.get.mockResolvedValue(JSON.stringify({ ...validData, attemptCount: 5 }));

      await expect(service.verifyOtp('challenge_123', '123456')).rejects.toThrow(HttpException);
      
      // Shouldn't even verify the hash
      expect(argon2.verify).not.toHaveBeenCalled();
    });

    it('should reject DB fallback when VerificationLog status is already VERIFIED', async () => {
      mockRedis.get.mockResolvedValue(null);
      mockPrisma.verificationLog.findUnique.mockResolvedValue({
        id: 'challenge_123',
        userId: 'u1',
        codeHash: 'hashed_otp',
        attempts: 1,
        status: VerificationStatus.VERIFIED,
        purpose: VerificationPurpose.LOGIN,
        expiresAt: new Date(Date.now() + 300000),
      });

      await expect(service.verifyOtp('challenge_123', '123456')).rejects.toThrow(UnauthorizedException);
      expect(argon2.verify).not.toHaveBeenCalled();
    });

    it('should reject OTP challenge when expectedPurpose does not match', async () => {
      mockRedis.get.mockResolvedValue(
        JSON.stringify({ ...validData, purpose: VerificationPurpose.LOGIN }),
      );

      await expect(
        service.verifyOtp('challenge_123', '123456', VerificationPurpose.PASSWORD_RESET),
      ).rejects.toThrow(UnauthorizedException);
      expect(argon2.verify).not.toHaveBeenCalled();
    });

    it('should reject PASSWORD_RESET OTP when verified without expectedPurpose (login path)', async () => {
      mockRedis.get.mockResolvedValue(
        JSON.stringify({ ...validData, purpose: VerificationPurpose.PASSWORD_RESET }),
      );

      await expect(service.verifyOtp('challenge_123', '123456')).rejects.toThrow(UnauthorizedException);
      expect(argon2.verify).not.toHaveBeenCalled();
    });

    it('should reject EMAIL channel VerificationLog on SMS verifyOtp DB fallback', async () => {
      mockRedis.get.mockResolvedValue(null);
      mockPrisma.verificationLog.findUnique.mockResolvedValue({
        id: 'email_challenge_1',
        userId: 'u1',
        identifier: 'user@example.com',
        channel: VerificationChannel.EMAIL,
        codeHash: 'hashed_otp',
        attempts: 0,
        status: VerificationStatus.PENDING,
        purpose: VerificationPurpose.LOGIN,
        expiresAt: new Date(Date.now() + 300000),
      });

      await expect(
        service.verifyOtp('email_challenge_1', '123456', VerificationPurpose.LOGIN),
      ).rejects.toThrow(UnauthorizedException);
      expect(argon2.verify).not.toHaveBeenCalled();
    });
  });

  describe('verifyEmailCode & verifyMobileCode attempt limits', () => {
    it('should block verifyEmailCode once MAX_ATTEMPTS is reached', async () => {
      mockPrisma.verificationLog.findFirst.mockResolvedValue({
        id: 'log_email_1',
        userId: 'u1',
        channel: VerificationChannel.EMAIL,
        status: VerificationStatus.PENDING,
        codeHash: 'hashed',
        attempts: 5,
        expiresAt: new Date(Date.now() + 60000),
      });

      await expect(service.verifyEmailCode('u1', '654321')).rejects.toThrow(HttpException);
      expect(argon2.verify).not.toHaveBeenCalled();
      expect(mockPrisma.verificationLog.update).toHaveBeenCalledWith({
        where: { id: 'log_email_1' },
        data: { status: VerificationStatus.FAILED },
      });
    });

    it('should scope verifyMobileCode lookup to identifier phone and block at MAX_ATTEMPTS', async () => {
      mockPrisma.verificationLog.findFirst.mockResolvedValue({
        id: 'log_sms_1',
        userId: 'u1',
        identifier: '+919876543210',
        channel: VerificationChannel.SMS,
        status: VerificationStatus.PENDING,
        codeHash: 'hashed',
        attempts: 5,
        expiresAt: new Date(Date.now() + 60000),
      });

      await expect(service.verifyMobileCode('u1', '+919876543210', '654321')).rejects.toThrow(HttpException);
      expect(mockPrisma.verificationLog.findFirst).toHaveBeenCalledWith(
        expect.objectContaining({
          where: expect.objectContaining({
            userId: 'u1',
            identifier: '+919876543210',
            channel: VerificationChannel.SMS,
          }),
        }),
      );
      expect(argon2.verify).not.toHaveBeenCalled();
    });
  });
});
