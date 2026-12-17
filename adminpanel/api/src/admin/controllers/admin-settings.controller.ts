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
import { MembershipRole, OrderStatus, SubscriptionStatus, VerificationStatus, AdminRole } from '@prisma/client';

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
    const [
      usersTotal,
      recentUsers,
      orgsTotal,
      projectsTotal,
      paidOrdersAgg,
      pendingOrdersCount,
      smsCount,
      verifiedCount,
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
    ]);

    let activeTrials = 0;
    let activePaidSubscriptions = 0;
    let expiredUsers = 0;
    let expiringSoon = 0;

    const BATCH_SIZE = 500;
    let cursorId: string | undefined;
    while (true) {
      const batch = await this.prisma.user.findMany({
        ...(cursorId ? { cursor: { id: cursorId }, skip: 1 } : {}),
        take: BATCH_SIZE,
        orderBy: { id: 'asc' },
        select: {
          id: true,
          createdAt: true,
          organizations: {
            take: 5,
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
      });
      if (batch.length === 0) break;
      cursorId = batch[batch.length - 1].id;

      for (const user of batch) {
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

      if (batch.length < BATCH_SIZE) break;
    }

    return {
      defaultFreeTrialDays: settings.defaultFreeTrialDays,
      usersTotal,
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
      recentUsers,
    };
  }
}
