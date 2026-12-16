import { Controller, Post, Body, HttpCode, HttpStatus, Get, Query, UseGuards, UseInterceptors, UploadedFile, BadRequestException } from '@nestjs/common';
import { AuthService } from './auth.service.js';
import { RegisterDto } from './dto/register.dto.js';
import { LoginDto } from './dto/login.dto.js';
import { RefreshDto } from './dto/refresh.dto.js';
import { VerifyEmailDto, SendOtpDto, VerifyOtpDto, VerifyIdentityDto } from './dto/verification.dto.js';
import { VerifyLoginOtpDto } from './dto/verify-otp.dto.js';
import { ForgotPasswordSendOtpDto, ForgotPasswordResetDto, CheckPhoneDto } from './dto/forgot-password.dto.js';
import { FileInterceptor } from '@nestjs/platform-express';
// @ts-ignore
import { diskStorage } from 'multer';
import { randomUUID } from 'crypto';
import { JwtAuthGuard } from './guards/jwt-auth.guard.js';
import { CurrentUser } from './decorators/current-user.decorator.js';
import type { User } from '@prisma/client';
import { Throttle } from '@nestjs/throttler';

import { PrismaService } from '../prisma.service.js';

const ALLOWED_UPLOAD_MIME_EXTENSIONS: Record<string, string> = {
  'image/jpeg': '.jpg',
  'image/jpg': '.jpg',
  'image/png': '.png',
  'image/webp': '.webp',
  'application/pdf': '.pdf',
};

const MAX_UPLOAD_BYTES = 5 * 1024 * 1024;

@Controller('auth')
export class AuthController {
  constructor(
    private readonly authService: AuthService,
    private readonly prisma: PrismaService,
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
  @Throttle({ default: { limit: 20, ttl: 900000 } })
  checkPhoneGet(@Query('phone') phone: string) {
    return this.authService.checkPhone(phone);
  }

  @Post('check-phone')
  @Throttle({ default: { limit: 20, ttl: 900000 } })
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
  @HttpCode(HttpStatus.OK)
  logout(@Body() dto: RefreshDto) {
    return this.authService.logout(dto.refreshToken);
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
      aadhaarNumber: user.aadhaarNumber ?? null,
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
  verifyIdentity(@CurrentUser() user: User, @Body() dto: VerifyIdentityDto) {
    return this.authService.verifyIdentity(user.id, dto.identityReference);
  }

  @Post('upload')
  @UseGuards(JwtAuthGuard)
  @Throttle({ default: { limit: 10, ttl: 60000 } })
  @UseInterceptors(FileInterceptor('file', {
    storage: diskStorage({
      destination: './uploads',
      filename: (_req: any, file: any, cb: any) => {
        const safeExt = ALLOWED_UPLOAD_MIME_EXTENSIONS[file.mimetype] || '.bin';
        cb(null, `${randomUUID()}${safeExt}`);
      },
    }),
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
  uploadFile(@UploadedFile() file: any) {
    if (!file) {
      throw new BadRequestException('A valid file upload is required.');
    }
    return { url: `/uploads/${file.filename}` };
  }
}
