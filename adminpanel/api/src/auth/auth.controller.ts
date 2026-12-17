import {
  Controller,
  Post,
  Body,
  HttpCode,
  HttpStatus,
  Get,
  Query,
  Param,
  UseGuards,
  UseInterceptors,
  UploadedFile,
  BadRequestException,
  ForbiddenException,
  NotFoundException,
  HttpException,
  Inject,
  Optional,
  Req,
  Res,
  StreamableFile,
} from '@nestjs/common';
import type { Request, Response } from 'express';
import { AuthService } from './auth.service.js';
import { RegisterDto } from './dto/register.dto.js';
import { LoginDto } from './dto/login.dto.js';
import { RefreshDto } from './dto/refresh.dto.js';
import { VerifyEmailDto, SendOtpDto, VerifyOtpDto, VerifyIdentityDto } from './dto/verification.dto.js';
import { VerifyLoginOtpDto } from './dto/verify-otp.dto.js';
import { ForgotPasswordSendOtpDto, ForgotPasswordResetDto, CheckPhoneDto } from './dto/forgot-password.dto.js';
import { DeleteAccountRequestDto } from './dto/verification.dto.js';
import { FileInterceptor } from '@nestjs/platform-express';
// @ts-ignore
import { memoryStorage } from 'multer';
import { randomUUID } from 'crypto';
import { createReadStream } from 'fs';
import { mkdir, stat, writeFile } from 'fs/promises';
import { join, resolve, sep } from 'path';
import { JwtAuthGuard } from './guards/jwt-auth.guard.js';
import { CurrentUser } from './decorators/current-user.decorator.js';
import { AdminRole, type User } from '@prisma/client';
import { Throttle } from '@nestjs/throttler';

import { PrismaService } from '../prisma.service.js';
import { maskAadhaar } from '../utils/aadhaar-crypto.util.js';
import { REDIS_CLIENT } from '../redis/redis.module.js';
import type { Redis } from 'ioredis';
import { AdminPermissions } from '../admin/constants/admin-permissions.js';

const ALLOWED_UPLOAD_MIME_EXTENSIONS: Record<string, string> = {
  'image/jpeg': '.jpg',
  'image/jpg': '.jpg',
  'image/png': '.png',
  'image/webp': '.webp',
  'application/pdf': '.pdf',
};

const UPLOAD_EXTENSION_MIME_TYPES: Record<string, string> = {
  jpg: 'image/jpeg',
  png: 'image/png',
  webp: 'image/webp',
  pdf: 'application/pdf',
};

const MAX_UPLOAD_BYTES = 5 * 1024 * 1024;
const DAILY_USER_UPLOAD_QUOTA = 20;
const SAFE_UPLOAD_FILENAME_REGEX = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}\.(jpg|png|webp|pdf)$/i;

function detectMagicBytes(buffer: Buffer): { mime: string; ext: string } | null {
  if (buffer.length >= 3 && buffer[0] === 0xff && buffer[1] === 0xd8 && buffer[2] === 0xff) {
    return { mime: 'image/jpeg', ext: '.jpg' };
  }
  if (
    buffer.length >= 8 &&
    buffer[0] === 0x89 &&
    buffer[1] === 0x50 &&
    buffer[2] === 0x4e &&
    buffer[3] === 0x47 &&
    buffer[4] === 0x0d &&
    buffer[5] === 0x0a &&
    buffer[6] === 0x1a &&
    buffer[7] === 0x0a
  ) {
    return { mime: 'image/png', ext: '.png' };
  }
  if (
    buffer.length >= 12 &&
    buffer.subarray(0, 4).toString('ascii') === 'RIFF' &&
    buffer.subarray(8, 12).toString('ascii') === 'WEBP'
  ) {
    return { mime: 'image/webp', ext: '.webp' };
  }
  if (buffer.length >= 5 && buffer.subarray(0, 5).toString('ascii') === '%PDF-') {
    return { mime: 'application/pdf', ext: '.pdf' };
  }
  return null;
}

@Controller('auth')
export class AuthController {
  constructor(
    private readonly authService: AuthService,
    private readonly prisma: PrismaService,
    @Optional() @Inject(REDIS_CLIENT) private readonly redis?: Redis,
  ) {}

  @Post('register')
  @Throttle({ default: { limit: 10, ttl: 900000 } })
  register(@Body() dto: RegisterDto) {
    return this.authService.register(dto);
  }

  @Post('login')
  @Throttle({ default: { limit: 10, ttl: 900000 } })
  @HttpCode(HttpStatus.OK)
  login(@Body() dto: LoginDto) {
    return this.authService.login(dto);
  }

  @Post('login/verify-otp')
  @Throttle({ default: { limit: 10, ttl: 900000 } })
  @HttpCode(HttpStatus.OK)
  verifyLoginOtp(@Body() dto: VerifyLoginOtpDto) {
    return this.authService.verifyLoginOtp(dto.challengeId, dto.otp);
  }

  @Get('check-phone')
  @UseGuards(JwtAuthGuard)
  @Throttle({ default: { limit: 10, ttl: 900000 } })
  checkPhoneGet(@Query('phone') phone: string) {
    return this.authService.checkPhone(phone);
  }

  @Post('check-phone')
  @UseGuards(JwtAuthGuard)
  @Throttle({ default: { limit: 10, ttl: 900000 } })
  @HttpCode(HttpStatus.OK)
  checkPhonePost(@Body() dto: CheckPhoneDto) {
    return this.authService.checkPhone(dto.phone);
  }

  @Post('forgot-password/send-otp')
  @Throttle({ default: { limit: 10, ttl: 900000 } })
  @HttpCode(HttpStatus.OK)
  forgotPasswordSendOtp(@Body() dto: ForgotPasswordSendOtpDto) {
    return this.authService.forgotPasswordSendOtp(dto.phone);
  }

  @Post('forgot-password/verify-otp')
  @Throttle({ default: { limit: 10, ttl: 900000 } })
  @HttpCode(HttpStatus.OK)
  forgotPasswordVerifyOtp(@Body() dto: VerifyLoginOtpDto) {
    return this.authService.forgotPasswordVerifyOtp(dto.challengeId, dto.otp);
  }

  @Post('forgot-password/reset')
  @Throttle({ default: { limit: 10, ttl: 900000 } })
  @HttpCode(HttpStatus.OK)
  forgotPasswordReset(@Body() dto: ForgotPasswordResetDto) {
    return this.authService.forgotPasswordReset(dto.challengeId, dto.otp, dto.newPassword);
  }

  @Post('refresh')
  @Throttle({ default: { limit: 20, ttl: 900000 } })
  @HttpCode(HttpStatus.OK)
  refresh(@Body() dto: RefreshDto) {
    return this.authService.refresh(dto);
  }

  @Post('logout')
  @Throttle({ default: { limit: 20, ttl: 900000 } })
  @HttpCode(HttpStatus.OK)
  logout(@Body() dto: RefreshDto, @Req() req: Request) {
    const authHeader = req.headers.authorization;
    const accessToken =
      typeof authHeader === 'string' && authHeader.startsWith('Bearer ')
        ? authHeader.slice(7).trim()
        : undefined;
    return this.authService.logout(dto.refreshToken, accessToken);
  }

  @Post('delete-account-request')
  @Throttle({ default: { limit: 5, ttl: 60000 } })
  @HttpCode(HttpStatus.OK)
  requestAccountDeletion(@Body() dto: DeleteAccountRequestDto, @Req() req: Request) {
    return this.authService.submitAccountDeletionRequest(
      dto.identifier,
      dto.reason,
      req.ip,
      req.headers['user-agent'],
    );
  }

  @Get('me')
  @UseGuards(JwtAuthGuard)
  async getMe(@CurrentUser() reqUser: User) {
    const user = await this.prisma.user.findUnique({
      where: { id: reqUser.id },
      include: { organizations: true },
    });
    if (!user) return null;

    return {
      id: user.id,
      email: user.email ?? '',
      phone: user.phone ?? '',
      firstName: user.firstName ?? '',
      lastName: user.lastName ?? '',
      gender: user.gender ?? null,
      aadhaarNumber: maskAadhaar(user.aadhaarNumber),
      status: user.status,
      emailVerified: user.email ? (user.emailVerifiedAt != null) : true,
      mobileVerified: user.mobileVerifiedAt != null,
      identityVerified: user.identityVerifiedAt != null,
      organizationId: user.organizations.length > 0 ? user.organizations[0].organizationId : null,
    };
  }

  @Post('email/send-code')
  @UseGuards(JwtAuthGuard)
  @Throttle({ default: { limit: 20, ttl: 900000 } })
  sendEmailCode(@CurrentUser() user: User) {
    return this.authService.sendEmailVerificationCode(user.id);
  }

  @Post('email/verify')
  @UseGuards(JwtAuthGuard)
  @Throttle({ default: { limit: 20, ttl: 900000 } })
  verifyEmail(@CurrentUser() user: User, @Body() dto: VerifyEmailDto) {
    return this.authService.verifyEmail(user.id, dto.token);
  }

  @Post('mobile/send-otp')
  @UseGuards(JwtAuthGuard)
  @Throttle({ default: { limit: 20, ttl: 900000 } })
  sendOtp(@CurrentUser() user: User, @Body() dto: SendOtpDto) {
    return this.authService.sendOtp(user.id, dto.phone);
  }

  @Post('mobile/verify-otp')
  @UseGuards(JwtAuthGuard)
  @Throttle({ default: { limit: 20, ttl: 900000 } })
  verifyOtp(@CurrentUser() user: User, @Body() dto: VerifyOtpDto) {
    return this.authService.verifyOtp(user.id, dto.phone, dto.code);
  }

  @Post('identity/verify')
  @UseGuards(JwtAuthGuard)
  @Throttle({ default: { limit: 5, ttl: 900000 } })
  verifyIdentity(@CurrentUser() user: User, @Body() dto: VerifyIdentityDto) {
    return this.authService.verifyIdentity(user.id, dto.identityReference);
  }

  @Post('upload')
  @UseGuards(JwtAuthGuard)
  @Throttle({ default: { limit: 10, ttl: 60000 } })
  @UseInterceptors(FileInterceptor('file', {
    storage: memoryStorage(),
    limits: { fileSize: MAX_UPLOAD_BYTES },
    fileFilter: (_req: any, file: any, cb: any) => {
      if (!ALLOWED_UPLOAD_MIME_EXTENSIONS[file.mimetype]) {
        return cb(
          new BadRequestException('Unsupported file type. Allowed formats: JPEG, PNG, WebP, PDF.'),
          false,
        );
      }
      cb(null, true);
    },
  }))
  async uploadFile(@CurrentUser() user: User, @UploadedFile() file: any) {
    if (!file || !file.buffer) {
      throw new BadRequestException('A valid file upload is required.');
    }

    if (this.redis) {
      try {
        const quotaKey = `upload_quota:${user.id}`;
        const count = await this.redis.incr(quotaKey);
        if (count === 1) {
          await this.redis.expire(quotaKey, 86400);
        }
        if (count > DAILY_USER_UPLOAD_QUOTA) {
          throw new HttpException(
            'Daily file upload quota exceeded. Please try again tomorrow.',
            HttpStatus.TOO_MANY_REQUESTS,
          );
        }
      } catch (err) {
        if (err instanceof HttpException) throw err;
      }
    }

    const detected = detectMagicBytes(file.buffer);
    const normalizedDeclaredMime = file.mimetype === 'image/jpg' ? 'image/jpeg' : file.mimetype;
    if (!detected || detected.mime !== normalizedDeclaredMime) {
      throw new BadRequestException('File contents do not match declared MIME type.');
    }

    await mkdir('./uploads', { recursive: true });
    const filename = `${randomUUID()}${detected.ext}`;
    await writeFile(join('./uploads', filename), file.buffer);
    return { url: `/uploads/${filename}` };
  }

  @Get('uploads/:filename')
  @UseGuards(JwtAuthGuard)
  async getUploadedFile(
    @CurrentUser() user: User,
    @Param('filename') filename: string,
    @Res({ passthrough: true }) res: Response,
  ) {
    if (!SAFE_UPLOAD_FILENAME_REGEX.test(filename)) {
      throw new BadRequestException('Invalid upload filename.');
    }

    const targetUrl = `/uploads/${filename}`;
    const isOwner = user.aadhaarFrontUrl === targetUrl || user.aadhaarBackUrl === targetUrl;

    if (!isOwner) {
      const adminMembership = await this.prisma.adminMembership.findUnique({
        where: { userId: user.id },
        include: { role: { include: { permissions: true } } },
      });
      const isActiveAdmin = Boolean(adminMembership?.isActive && adminMembership.role?.isActive);
      const isSuperAdmin =
        isActiveAdmin && adminMembership?.role?.name === AdminRole.SUPER_ADMIN;
      const canReadUsers =
        isActiveAdmin &&
        adminMembership?.role?.permissions?.some((p) => p.action === AdminPermissions.USERS_READ);

      if (!isSuperAdmin && !canReadUsers) {
        throw new ForbiddenException('You do not have access to this file.');
      }
    }

    const uploadsRoot = resolve(process.cwd(), 'uploads');
    const filePath = resolve(uploadsRoot, filename);
    if (!filePath.startsWith(`${uploadsRoot}${sep}`)) {
      throw new BadRequestException('Invalid file path.');
    }

    try {
      await stat(filePath);
    } catch {
      throw new NotFoundException('Uploaded file not found.');
    }

    const ext = filename.split('.').pop()?.toLowerCase() ?? '';
    res.setHeader('Content-Type', UPLOAD_EXTENSION_MIME_TYPES[ext] || 'application/octet-stream');
    res.setHeader('X-Content-Type-Options', 'nosniff');
    res.setHeader('Cache-Control', 'private, no-store');

    return new StreamableFile(createReadStream(filePath));
  }
}
