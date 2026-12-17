import { Body, Controller, Get, Inject, Optional, Patch, UseGuards } from '@nestjs/common';
import { IsBoolean, IsEmail, IsInt, IsNumber, IsOptional, IsString, Max, Min } from 'class-validator';
import { Type } from 'class-transformer';
import { JwtAuthGuard } from '../../auth/guards/jwt-auth.guard.js';
import { AdminPermissionGuard, RequireAdminPermission } from '../../auth/guards/admin-permission.guard.js';
import { CurrentUser } from '../../auth/decorators/current-user.decorator.js';
import { AdminPermissions } from '../constants/admin-permissions.js';
import { AppSettingsService } from '../../billing/services/app-settings.service.js';
import { AdminAuditService } from '../services/admin-audit.service.js';
import { PrismaService } from '../../prisma.service.js';
import { OrderStatus, VerificationStatus, AdminRole } from '@prisma/client';
import { REDIS_CLIENT } from '../../redis/redis.module.js';
import type { Redis } from 'ioredis';

export class UpdateAppSettingsDto {
  @IsOptional()
  @Type(() => Number)
  @IsInt()
  @Min(1)
  @Max(3650)
  defaultFreeTrialDays?: number;

  @IsOptional()
  @IsEmail()
  supportEmail?: string;

  @IsOptional()
  @IsBoolean()
  trialBannerEnabled?: boolean;

  @IsOptional()
  @IsString()
  trialBannerTitle?: string;

  @IsOptional()
  @Type(() => Number)
  @IsNumber()
  @Min(0)
  @Max(1000)
  smsOtpCostInr?: number;
}

@Controller('admin')
@UseGuards(JwtAuthGuard, AdminPermissionGuard)
export class AdminSettingsController {
  constructor(
    private readonly appSettingsService: AppSettingsService,
    private readonly auditService: AdminAuditService,
    private readonly prisma: PrismaService,
    @Optional() @Inject(REDIS_CLIENT) private readonly redis?: Redis,
  ) {}

  @Get('settings')
  @RequireAdminPermission(AdminPermissions.SETTINGS_READ)
  async getSettings() {
    return this.appSettingsService.getSettings();
  }

  @Patch('settings')
  @RequireAdminPermission(AdminPermissions.SETTINGS_WRITE)
  async updateSettings(@CurrentUser() actor: any, @Body() dto: UpdateAppSettingsDto) {
    const before = await this.appSettingsService.getSettings();
    const after = await this.appSettingsService.updateSettings(dto);

    await this.auditService.log(
      actor.id,
      'APP_SETTINGS_UPDATED',
      'AppSetting',
      'default',
      null,
      before,
      after,
    );

    return after;
  }

  @Get('dashboard-stats')
  @RequireAdminPermission(AdminPermissions.USERS_READ)
  async getDashboardStats(@CurrentUser() currentUser: { id: string }) {
    const adminMembership = currentUser?.id
      ? await this.prisma.adminMembership.findUnique({
          where: { userId: currentUser.id },
          include: { role: { include: { permissions: true } } },
        })
      : null;
    const isSuperAdmin = adminMembership?.role?.name === AdminRole.SUPER_ADMIN;
    const perms = new Set(adminMembership?.role?.permissions?.map((p) => p.action) ?? []);
    const canViewFinance =
      isSuperAdmin ||
      perms.has(AdminPermissions.ORDERS_READ) ||
      perms.has(AdminPermissions.PAYMENTS_READ);

    const settings = await this.appSettingsService.getSettings();
    const cacheKey = `admin:dashboard-stats:${canViewFinance ? 'fin' : 'basic'}:${settings.defaultFreeTrialDays}`;

    if (this.redis) {
      try {
        const cached = await this.redis.get(cacheKey);
        if (cached) {
          return JSON.parse(cached);
        }
      } catch {
        // Fallback to live DB query if Redis read fails
      }
    }

    const trialDays = Math.max(1, settings.defaultFreeTrialDays || 15);

    const [
      usersTotal,
      recentUsers,
      orgsTotal,
      projectsTotal,
      paidOrdersAgg,
      pendingOrdersCount,
      smsCount,
      verifiedCount,
      statusBuckets,
    ] = await Promise.all([
      this.prisma.user.count(),
      this.prisma.user.findMany({
        take: 5,
        orderBy: { createdAt: 'desc' },
        select: {
          id: true,
          firstName: true,
          lastName: true,
          phone: true,
          email: true,
          status: true,
          createdAt: true,
        },
      }),
      this.prisma.organization.count(),
      this.prisma.project.count(),
      canViewFinance
        ? this.prisma.order.aggregate({
            where: { status: OrderStatus.PAID },
            _sum: { totalAmount: true },
            _count: true,
          })
        : Promise.resolve({ _sum: { totalAmount: null }, _count: 0 }),
      canViewFinance
        ? this.prisma.order.count({ where: { status: OrderStatus.PENDING } })
        : Promise.resolve(0),
      this.prisma.verificationLog.count({ where: { channel: 'SMS' } }),
      this.prisma.verificationLog.count({ where: { status: VerificationStatus.VERIFIED } }),
      this.prisma.$queryRaw<
        Array<{
          active_trials: bigint | number;
          expiring_soon: bigint | number;
          active_paid: bigint | number;
          expired_users: bigint | number;
        }>
      >`
        WITH user_summary AS (
          SELECT
            sub.status AS sub_status,
            CASE
              WHEN sub."currentPeriodEnd" IS NOT NULL THEN (sub."currentPeriodEnd" AT TIME ZONE 'UTC')
              ELSE NULL
            END AS period_end,
            (date_trunc('day', NOW() AT TIME ZONE 'Asia/Kolkata') AT TIME ZONE 'Asia/Kolkata') AS today_ist_midnight,
            ((date_trunc('day', (u."createdAt" AT TIME ZONE 'UTC') AT TIME ZONE 'Asia/Kolkata') + (${trialDays}::int * INTERVAL '1 day')) AT TIME ZONE 'Asia/Kolkata') AS default_trial_end
          FROM "User" u
          LEFT JOIN LATERAL (
            SELECT om."organizationId"
            FROM "OrganizationMember" om
            WHERE om."userId" = u.id
            ORDER BY CASE WHEN om.role = 'OWNER' THEN 0 ELSE 1 END, om."createdAt" ASC
            LIMIT 1
          ) pm ON true
          LEFT JOIN LATERAL (
            SELECT s.status, s."currentPeriodEnd"
            FROM "Subscription" s
            WHERE s."organizationId" = pm."organizationId"
            ORDER BY s."updatedAt" DESC
            LIMIT 1
          ) sub ON true
        ),
        classified AS (
          SELECT
            CASE
              WHEN sub_status IS NULL AND NOW() < default_trial_end THEN 'TRIAL'
              WHEN sub_status = 'TRIALING' AND (period_end IS NULL OR NOW() < period_end) THEN 'TRIAL'
              WHEN sub_status = 'ACTIVE' AND (period_end IS NULL OR NOW() < period_end) THEN 'PAID'
              ELSE 'EXPIRED'
            END AS bucket,
            CASE
              WHEN sub_status IS NULL THEN default_trial_end
              ELSE period_end
            END AS effective_end,
            today_ist_midnight
          FROM user_summary
        )
        SELECT
          COUNT(*) FILTER (WHERE bucket = 'TRIAL') AS active_trials,
          COUNT(*) FILTER (
            WHERE bucket = 'TRIAL'
              AND effective_end IS NOT NULL
              AND GREATEST(
                1,
                ROUND(
                  EXTRACT(
                    EPOCH FROM (
                      (date_trunc('day', effective_end AT TIME ZONE 'Asia/Kolkata') AT TIME ZONE 'Asia/Kolkata')
                      - today_ist_midnight
                    )
                  ) / 86400.0
                )
              ) <= 3
          ) AS expiring_soon,
          COUNT(*) FILTER (WHERE bucket = 'PAID') AS active_paid,
          COUNT(*) FILTER (WHERE bucket = 'EXPIRED') AS expired_users
        FROM classified
      `,
    ]);

    const bucketRow = statusBuckets[0] ?? {
      active_trials: 0,
      expiring_soon: 0,
      active_paid: 0,
      expired_users: 0,
    };

    const result = {
      defaultFreeTrialDays: settings.defaultFreeTrialDays,
      usersTotal,
      orgsTotal,
      projectsTotal,
      activeTrials: Number(bucketRow.active_trials ?? 0),
      expiringSoon: Number(bucketRow.expiring_soon ?? 0),
      activePaidSubscriptions: Number(bucketRow.active_paid ?? 0),
      expiredUsers: Number(bucketRow.expired_users ?? 0),
      totalRevenue: paidOrdersAgg._sum.totalAmount ? Number(paidOrdersAgg._sum.totalAmount) : 0,
      paidOrdersCount: paidOrdersAgg._count,
      pendingOrdersCount,
      smsCount,
      verifiedCount,
      recentUsers,
    };

    if (this.redis) {
      try {
        await this.redis.set(cacheKey, JSON.stringify(result), 'EX', 30);
      } catch {
        // Ignore Redis write failures
      }
    }

    return result;
  }
}
