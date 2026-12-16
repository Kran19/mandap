import { Body, Controller, Get, Patch, UseGuards } from '@nestjs/common';
import { IsBoolean, IsEmail, IsInt, IsNumber, IsOptional, IsString, Max, Min } from 'class-validator';
import { Type } from 'class-transformer';
import { JwtAuthGuard } from '../../auth/guards/jwt-auth.guard.js';
import { AdminPermissionGuard, RequireAdminPermission } from '../../auth/guards/admin-permission.guard.js';
import { CurrentUser } from '../../auth/decorators/current-user.decorator.js';
import { AdminPermissions } from '../constants/admin-permissions.js';
import { AppSettingsService } from '../../billing/services/app-settings.service.js';
import { AdminAuditService } from '../services/admin-audit.service.js';
import { PrismaService } from '../../prisma.service.js';
import { resolveSubscriptionSummary } from '../../billing/utils/ist-trial.util.js';
import { MembershipRole, OrderStatus, SubscriptionStatus, VerificationStatus } from '@prisma/client';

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
  async getDashboardStats() {
    const settings = await this.appSettingsService.getSettings();
    const [
      users,
      orgsTotal,
      projectsTotal,
      paidOrdersAgg,
      pendingOrdersCount,
      smsCount,
      verifiedCount,
    ] = await Promise.all([
      this.prisma.user.findMany({
        select: {
          id: true,
          firstName: true,
          lastName: true,
          phone: true,
          email: true,
          status: true,
          createdAt: true,
          organizations: {
            orderBy: { createdAt: 'asc' },
            include: {
              organization: {
                include: {
                  subscriptions: {
                    orderBy: { updatedAt: 'desc' },
                    take: 1,
                    include: { plan: true },
                  },
                },
              },
            },
          },
        },
        orderBy: { createdAt: 'desc' },
      }),
      this.prisma.organization.count(),
      this.prisma.project.count(),
      this.prisma.order.aggregate({
        where: { status: OrderStatus.PAID },
        _sum: { totalAmount: true },
        _count: true,
      }),
      this.prisma.order.count({ where: { status: OrderStatus.PENDING } }),
      this.prisma.verificationLog.count({ where: { channel: 'SMS' } }),
      this.prisma.verificationLog.count({ where: { status: VerificationStatus.VERIFIED } }),
    ]);

    let activeTrials = 0;
    let activePaidSubscriptions = 0;
    let expiredUsers = 0;
    let expiringSoon = 0;

    for (const user of users) {
      const primaryMembership =
        user.organizations.find((m) => m.role === MembershipRole.OWNER) ?? user.organizations[0];
      const org = primaryMembership?.organization ?? null;
      const latestSub = org?.subscriptions?.[0] ?? null;

      const summary = resolveSubscriptionSummary({
        userCreatedAt: user.createdAt,
        organizationId: org?.id ?? null,
        organizationName: org?.name ?? null,
        defaultFreeTrialDays: settings.defaultFreeTrialDays,
        subscription: latestSub,
      });

      if (summary.subscriptionStatus === SubscriptionStatus.TRIALING && summary.applicationAccess) {
        activeTrials++;
        if (summary.remainingDays <= 3) expiringSoon++;
      } else if (summary.subscriptionStatus === SubscriptionStatus.ACTIVE && summary.applicationAccess) {
        activePaidSubscriptions++;
      } else {
        expiredUsers++;
      }
    }

    return {
      defaultFreeTrialDays: settings.defaultFreeTrialDays,
      usersTotal: users.length,
      orgsTotal,
      projectsTotal,
      activeTrials,
      expiringSoon,
      activePaidSubscriptions,
      expiredUsers,
      totalRevenue: paidOrdersAgg._sum.totalAmount ? Number(paidOrdersAgg._sum.totalAmount) : 0,
      paidOrdersCount: paidOrdersAgg._count,
      pendingOrdersCount,
      smsCount,
      verifiedCount,
      recentUsers: users.slice(0, 5).map((u) => ({
        id: u.id,
        firstName: u.firstName,
        lastName: u.lastName,
        phone: u.phone,
        email: u.email,
        status: u.status,
        createdAt: u.createdAt,
      })),
    };
  }
}
