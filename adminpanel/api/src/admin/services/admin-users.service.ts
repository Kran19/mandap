import {
  Injectable,
  NotFoundException,
  BadRequestException,
  ConflictException,
  ForbiddenException,
  Optional,
} from '@nestjs/common';
import * as crypto from 'crypto';
import * as argon2 from 'argon2';
import { PrismaService } from '../../prisma.service.js';
import { AdminAuditService } from './admin-audit.service.js';
import { AdminPermissions } from '../constants/admin-permissions.js';
import { AuthService } from '../../auth/auth.service.js';
import {
  AdminUserQueryDto,
  AdminCreateUserDto,
  AdminUpdateUserDto,
  AdminExtendUserTrialDto,
  AdminBulkExtendTrialDto,
} from '../dto/admin-users.dto.js';
import { AdminRole, MembershipRole, SubscriptionStatus, UserStatus } from '@prisma/client';
import { SubscriptionsService } from '../../billing/services/subscriptions.service.js';
import { AppSettingsService } from '../../billing/services/app-settings.service.js';
import {
  addIstCalendarDays,
  resolveSubscriptionSummary,
} from '../../billing/utils/ist-trial.util.js';
import { normalizePhone } from '../../utils/phone.util.js';
import { encryptAadhaar, maskAadhaar } from '../../utils/aadhaar-crypto.util.js';

@Injectable()
export class AdminUsersService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly auditService: AdminAuditService,
    private readonly subscriptionsService: SubscriptionsService,
    private readonly appSettingsService: AppSettingsService,
    @Optional() private readonly authService?: AuthService,
  ) {}

  private pickPrimaryMembership(organizations: any[]) {
    if (!organizations || organizations.length === 0) return null;
    return organizations.find((m) => m.role === MembershipRole.OWNER) ?? organizations[0];
  }

  private async getActorAdminRole(actorId: string): Promise<AdminRole | null> {
    const actorMembership = await this.prisma.adminMembership.findUnique({
      where: { userId: actorId },
      include: { role: { select: { name: true, isActive: true } } },
    });
    if (!actorMembership?.isActive || !actorMembership.role?.isActive) {
      return null;
    }
    return actorMembership.role.name;
  }

  private mapUserSummary(user: any, defaultFreeTrialDays: number) {
    const primaryMembership = this.pickPrimaryMembership(user.organizations);
    const org = primaryMembership?.organization ?? null;
    const latestSub = org?.subscriptions?.[0] ?? null;

    const subscription = resolveSubscriptionSummary({
      userCreatedAt: user.createdAt,
      organizationId: org?.id ?? null,
      organizationName: org?.name ?? null,
      defaultFreeTrialDays,
      subscription: latestSub,
    });

    return {
      id: user.id,
      email: user.email,
      firstName: user.firstName,
      lastName: user.lastName,
      phone: user.phone,
      gender: user.gender ?? null,
      aadhaarNumber: maskAadhaar(user.aadhaarNumber),
      aadhaarFrontUrl: user.aadhaarFrontUrl ?? null,
      aadhaarBackUrl: user.aadhaarBackUrl ?? null,
      emailVerifiedAt: user.emailVerifiedAt ?? null,
      mobileVerifiedAt: user.mobileVerifiedAt ?? null,
      identityVerifiedAt: user.identityVerifiedAt ?? null,
      status: user.status,
      createdAt: user.createdAt,
      updatedAt: user.updatedAt ?? null,
      lastLoginAt: user.lastLoginAt ?? null,
      subscription,
    };
  }

  async findAll(query: AdminUserQueryDto) {
    const { page = 1, limit = 20, status, trialFilter, search, skip } = query;
    const defaultFreeTrialDays = await this.appSettingsService.getDefaultFreeTrialDays();

    const where: any = {};
    if (status) where.status = status;
    if (search) {
      const trimmed = search.trim();
      const digits = trimmed.replace(/[^0-9]/g, '');
      where.OR = [
        { email: { contains: trimmed, mode: 'insensitive' } },
        { firstName: { contains: trimmed, mode: 'insensitive' } },
        { lastName: { contains: trimmed, mode: 'insensitive' } },
        { phone: { contains: trimmed, mode: 'insensitive' } },
        { aadhaarNumber: { contains: trimmed, mode: 'insensitive' } },
      ];
      if (digits.length >= 4) {
        where.OR.push({ phone: { contains: digits } });
      }
    }

    const userSelect = {
      id: true,
      email: true,
      firstName: true,
      lastName: true,
      phone: true,
      gender: true,
      aadhaarNumber: true,
      aadhaarFrontUrl: true,
      aadhaarBackUrl: true,
      emailVerifiedAt: true,
      mobileVerifiedAt: true,
      identityVerifiedAt: true,
      status: true,
      createdAt: true,
      updatedAt: true,
      lastLoginAt: true,
      organizations: {
        orderBy: { createdAt: 'asc' as const },
        include: {
          organization: {
            include: {
              subscriptions: {
                orderBy: { updatedAt: 'desc' as const },
                take: 1,
                include: { plan: true },
              },
            },
          },
        },
      },
    };

    if (trialFilter && trialFilter !== 'ALL') {
      const BATCH_SIZE = 500;
      const MAX_SCAN = 5000;
      const filtered: ReturnType<AdminUsersService['mapUserSummary']>[] = [];
      let cursorId: string | undefined;
      let scanned = 0;

      while (scanned < MAX_SCAN) {
        const batch = await this.prisma.user.findMany({
          where,
          ...(cursorId ? { cursor: { id: cursorId }, skip: 1 } : {}),
          take: BATCH_SIZE,
          orderBy: [{ createdAt: 'desc' }, { id: 'asc' }],
          select: userSelect,
        });
        if (batch.length === 0) break;
        scanned += batch.length;
        cursorId = batch[batch.length - 1].id;

        for (const rawUser of batch) {
          const summary = this.mapUserSummary(rawUser, defaultFreeTrialDays);
          const st = summary.subscription?.subscriptionStatus;
          const matches =
            (trialFilter === 'TRIALING' &&
              st === SubscriptionStatus.TRIALING &&
              summary.subscription?.applicationAccess) ||
            (trialFilter === 'ACTIVE' &&
              st === SubscriptionStatus.ACTIVE &&
              summary.subscription?.applicationAccess) ||
            (trialFilter === 'EXPIRED' && !summary.subscription?.applicationAccess);
          if (matches) {
            filtered.push(summary);
          }
        }

        if (batch.length < BATCH_SIZE) break;
      }

      const startIdx = skip ?? (page - 1) * limit;
      return {
        data: filtered.slice(startIdx, startIdx + limit),
        meta: { total: filtered.length, page, limit },
      };
    }

    const [rawUsers, total] = await Promise.all([
      this.prisma.user.findMany({
        where,
        skip,
        take: limit,
        orderBy: { createdAt: 'desc' },
        select: userSelect,
      }),
      this.prisma.user.count({ where }),
    ]);

    return {
      data: rawUsers.map((u) => this.mapUserSummary(u, defaultFreeTrialDays)),
      meta: { total, page, limit },
    };
  }

  async findOne(id: string) {
    const defaultFreeTrialDays = await this.appSettingsService.getDefaultFreeTrialDays();

    const user = await this.prisma.user.findUnique({
      where: { id },
      select: {
        id: true,
        email: true,
        firstName: true,
        lastName: true,
        phone: true,
        gender: true,
        aadhaarNumber: true,
        aadhaarFrontUrl: true,
        aadhaarBackUrl: true,
        emailVerifiedAt: true,
        mobileVerifiedAt: true,
        identityVerifiedAt: true,
        status: true,
        createdAt: true,
        updatedAt: true,
        lastLoginAt: true,
        organizations: {
          orderBy: { createdAt: 'asc' },
          include: {
            organization: {
              include: {
                _count: { select: { members: true, projects: true } },
                subscriptions: {
                  orderBy: { updatedAt: 'desc' },
                  take: 1,
                  include: {
                    plan: true,
                    events: { orderBy: { createdAt: 'desc' }, take: 20 },
                  },
                },
              },
            },
          },
        },
        trialClaims: {
          orderBy: { createdAt: 'desc' },
          take: 5,
          include: { plan: { select: { id: true, name: true, slug: true } } },
        },
      },
    });

    if (!user) {
      throw new NotFoundException('User not found');
    }

    const orgIds = user.organizations.map((m) => m.organizationId);
    const identifierFilters: any[] = [{ userId: user.id }];
    if (user.phone) identifierFilters.push({ identifier: user.phone });
    if (user.email) identifierFilters.push({ identifier: user.email });

    const [projects, orders, payments, verificationLogs] = await Promise.all([
      orgIds.length > 0
        ? this.prisma.project.findMany({
            where: { organizationId: { in: orgIds } },
            orderBy: { updatedAt: 'desc' },
            take: 25,
            include: {
              organization: { select: { id: true, name: true } },
              _count: { select: { versions: true } },
            },
          })
        : Promise.resolve([]),
      orgIds.length > 0
        ? this.prisma.order.findMany({
            where: {
              OR: [{ userId: user.id }, { organizationId: { in: orgIds } }],
            },
            orderBy: { createdAt: 'desc' },
            take: 25,
            include: { items: true },
          })
        : Promise.resolve([]),
      orgIds.length > 0
        ? this.prisma.payment.findMany({
            where: { organizationId: { in: orgIds } },
            orderBy: { createdAt: 'desc' },
            take: 25,
            include: { order: { select: { orderNumber: true } }, refunds: true },
          })
        : Promise.resolve([]),
      this.prisma.verificationLog.findMany({
        where: { OR: identifierFilters },
        orderBy: { createdAt: 'desc' },
        take: 25,
        select: {
          id: true,
          identifier: true,
          channel: true,
          purpose: true,
          status: true,
          attempts: true,
          gatewayMsgId: true,
          gatewayStatus: true,
          expiresAt: true,
          verifiedAt: true,
          createdAt: true,
        },
      }),
    ]);

    const summary = this.mapUserSummary(user, defaultFreeTrialDays);
    const primaryMembership = this.pickPrimaryMembership(user.organizations);
    const subscriptionEvents =
      primaryMembership?.organization?.subscriptions?.[0]?.events ?? [];

    return {
      ...summary,
      organizations: user.organizations.map((m) => ({
        membershipId: m.id,
        role: m.role,
        joinedAt: m.createdAt,
        organization: {
          id: m.organization.id,
          name: m.organization.name,
          slug: m.organization.slug,
          status: m.organization.status,
          memberCount: m.organization._count?.members ?? 0,
          projectCount: m.organization._count?.projects ?? 0,
        },
      })),
      projects,
      orders,
      payments,
      verificationLogs,
      trialClaims: user.trialClaims,
      subscriptionEvents,
    };
  }

  async createUser(actorId: string, dto: AdminCreateUserDto) {
    if (dto.trialDays !== undefined || dto.subscriptionStatus !== undefined) {
      const actorMembership = await this.prisma.adminMembership.findUnique({
        where: { userId: actorId },
        include: { role: { include: { permissions: true } } },
      });
      const isSuperAdmin =
        actorMembership?.isActive &&
        actorMembership.role?.isActive &&
        actorMembership.role.name === AdminRole.SUPER_ADMIN;
      const hasSubWrite =
        actorMembership?.isActive &&
        actorMembership.role?.isActive &&
        actorMembership.role.permissions.some((p) => p.action === AdminPermissions.SUBSCRIPTIONS_WRITE);

      if (!isSuperAdmin && !hasSubWrite) {
        throw new ForbiddenException(
          'SUBSCRIPTIONS_WRITE permission is required to provision trials or subscriptions.',
        );
      }
    }

    const normalizedPhone = normalizePhone(dto.phone);
    const normalizedEmail = dto.email?.trim() ? dto.email.trim().toLowerCase() : null;

    const existingPhone = await this.prisma.user.findUnique({ where: { phone: normalizedPhone } });
    if (existingPhone) {
      throw new ConflictException('A user with this phone number already exists.');
    }

    if (normalizedEmail) {
      const existingEmail = await this.prisma.user.findUnique({ where: { email: normalizedEmail } });
      if (existingEmail) {
        throw new ConflictException('A user with this email address already exists.');
      }
    }

    const passwordHash = await argon2.hash(dto.password);
    const defaultTrialDays = await this.appSettingsService.getDefaultFreeTrialDays();
    const markVerified = dto.markVerified ?? true;
    const now = new Date();

    return this.prisma.$transaction(async (tx) => {
      const created = await tx.user.create({
        data: {
          phone: normalizedPhone,
          email: normalizedEmail,
          passwordHash,
          firstName: dto.firstName?.trim() || null,
          lastName: dto.lastName?.trim() || null,
          gender: dto.gender?.trim() || null,
          aadhaarNumber: encryptAadhaar(dto.aadhaarNumber),
          status: UserStatus.ACTIVE,
          mobileVerifiedAt: markVerified ? now : null,
          emailVerifiedAt: markVerified && normalizedEmail ? now : null,
          identityVerifiedAt: markVerified ? now : null,
        },
      });

      const orgName = created.firstName
        ? `${created.firstName}'s Workspace`
        : created.email
        ? `${created.email.split('@')[0]}'s Workspace`
        : `Workspace ${created.id.substring(0, 8)}`;

      const org = await tx.organization.create({
        data: {
          name: orgName,
          slug: crypto.randomUUID(),
        },
      });

      await tx.organizationMember.create({
        data: {
          userId: created.id,
          organizationId: org.id,
          role: MembershipRole.OWNER,
        },
      });

      if (dto.trialDays || dto.subscriptionStatus) {
        await this.subscriptionsService.manageOrganizationSubscription(tx, {
          organizationId: org.id,
          userCreatedAt: created.createdAt,
          mode: 'set_days',
          days: dto.trialDays ?? defaultTrialDays,
          targetStatus: dto.subscriptionStatus ?? SubscriptionStatus.TRIALING,
          defaultFreeTrialDays: defaultTrialDays,
          actorId,
          reason: 'Initial admin provisioning',
        });
      }

      await this.auditService.log(
        actorId,
        'USER_CREATED',
        'User',
        created.id,
        { phone: normalizedPhone, email: normalizedEmail },
        null,
        { id: created.id, phone: normalizedPhone, email: normalizedEmail },
        tx,
      );

      return { id: created.id, phone: normalizedPhone, email: normalizedEmail };
    });
  }

  async extendTrial(actorId: string, id: string, dto: AdminExtendUserTrialDto) {
    const user = await this.prisma.user.findUnique({
      where: { id },
      include: {
        organizations: {
          orderBy: { createdAt: 'asc' },
          include: { organization: true },
        },
      },
    });

    if (!user) {
      throw new NotFoundException('User not found');
    }

    const mode = dto.mode ?? 'add';
    if (mode === 'add' && (dto.days === undefined || dto.days < 1)) {
      throw new BadRequestException('days must be at least 1 when adding days.');
    }
    if (mode === 'set_days' && (dto.days === undefined || dto.days < 0)) {
      throw new BadRequestException('days must be >= 0 when setting remaining days.');
    }

    let exactEndDate: Date | undefined;
    if (mode === 'set_end_date') {
      if (!dto.exactEndDate) {
        throw new BadRequestException('exactEndDate is required when mode is set_end_date.');
      }
      // If YYYY-MM-DD is provided, grant access through end of that IST calendar day
      if (/^\d{4}-\d{2}-\d{2}$/.test(dto.exactEndDate.trim())) {
        const parsedDay = new Date(`${dto.exactEndDate.trim()}T12:00:00.000+05:30`);
        if (isNaN(parsedDay.getTime())) {
          throw new BadRequestException('Invalid exactEndDate format.');
        }
        exactEndDate = addIstCalendarDays(parsedDay, 1);
      } else {
        const parsed = new Date(dto.exactEndDate);
        if (isNaN(parsed.getTime())) {
          throw new BadRequestException('Invalid exactEndDate format.');
        }
        exactEndDate = parsed;
      }
    }

    const defaultFreeTrialDays = await this.appSettingsService.getDefaultFreeTrialDays();

    return this.prisma.$transaction(async (tx) => {
      let membership = this.pickPrimaryMembership(user.organizations);
      let organizationId = membership?.organizationId;
      let organizationName = membership?.organization?.name ?? null;

      if (!organizationId) {
        const orgName = user.email
          ? `${user.email.split('@')[0]}'s Workspace`
          : `Workspace ${user.id.substring(0, 8)}`;
        const org = await tx.organization.create({
          data: {
            name: orgName,
            slug: crypto.randomUUID(),
          },
        });
        await tx.organizationMember.create({
          data: {
            userId: user.id,
            organizationId: org.id,
            role: MembershipRole.OWNER,
          },
        });
        organizationId = org.id;
        organizationName = org.name;
      }

      const { before, after } = await this.subscriptionsService.manageOrganizationSubscription(tx, {
        organizationId,
        userCreatedAt: user.createdAt,
        mode,
        days: dto.days,
        exactEndDate,
        targetStatus: dto.status,
        planId: dto.planId,
        defaultFreeTrialDays,
        actorId,
        reason: dto.reason,
      });

      await this.auditService.log(
        actorId,
        'TRIAL_EXTENDED',
        'Subscription',
        after.id,
        {
          targetUserId: user.id,
          phone: user.phone,
          organizationId,
          mode,
          days: dto.days ?? null,
          reason: dto.reason ?? null,
        },
        before,
        after,
        tx,
      );

      const summary = resolveSubscriptionSummary({
        userCreatedAt: user.createdAt,
        organizationId,
        organizationName,
        defaultFreeTrialDays,
        subscription: after,
      });

      return {
        success: true,
        daysAdded: dto.days ?? 0,
        subscription: summary,
      };
    });
  }

  async bulkExtendTrial(actorId: string, dto: AdminBulkExtendTrialDto) {
    if (!dto.applyToAll && (!dto.userIds || dto.userIds.length === 0)) {
      throw new BadRequestException('Provide userIds or set applyToAll=true.');
    }

    const MAX_BULK_USERS = 500;
    const where: any = dto.applyToAll ? { status: UserStatus.ACTIVE } : { id: { in: dto.userIds } };
    const users = await this.prisma.user.findMany({
      where,
      select: { id: true },
      take: MAX_BULK_USERS + 1,
    });

    if (users.length > MAX_BULK_USERS) {
      throw new BadRequestException(
        `Bulk trial extension is capped at ${MAX_BULK_USERS} users per request. Please select a smaller batch.`,
      );
    }

    let updatedCount = 0;
    const CHUNK_SIZE = 10;
    for (let i = 0; i < users.length; i += CHUNK_SIZE) {
      const chunk = users.slice(i, i + CHUNK_SIZE);
      await Promise.all(
        chunk.map((u) =>
          this.extendTrial(actorId, u.id, {
            mode: 'add',
            days: dto.days,
            status: dto.status ?? SubscriptionStatus.TRIALING,
            reason: dto.reason ?? 'Bulk admin trial update',
          }),
        ),
      );
      updatedCount += chunk.length;
    }

    return {
      success: true,
      updatedCount,
      daysAdded: dto.days,
    };
  }

  async resetTrialClaim(actorId: string, id: string) {
    const user = await this.prisma.user.findUnique({
      where: { id },
      include: { organizations: true },
    });
    if (!user) throw new NotFoundException('User not found');

    const orgIds = user.organizations.map((m) => m.organizationId);

    const result = await this.prisma.$transaction(async (tx) => {
      const deletedClaims = await tx.trialClaim.deleteMany({
        where: {
          OR: [{ userId: id }, ...(orgIds.length ? [{ organizationId: { in: orgIds } }] : [])],
        },
      });
      const deletedSetups = await tx.trialSetup.deleteMany({
        where: {
          OR: [{ userId: id }, ...(orgIds.length ? [{ organizationId: { in: orgIds } }] : [])],
        },
      });

      await this.auditService.log(
        actorId,
        'TRIAL_CLAIM_RESET',
        'User',
        id,
        { deletedClaims: deletedClaims.count, deletedSetups: deletedSetups.count },
        null,
        null,
        tx,
      );

      return { deletedClaims: deletedClaims.count, deletedSetups: deletedSetups.count };
    });

    return { success: true, ...result };
  }

  async updateUser(actorId: string, id: string, dto: AdminUpdateUserDto) {
    const existing = await this.prisma.user.findUnique({
      where: { id },
      include: {
        adminMembership: {
          include: { role: { select: { name: true, isActive: true } } },
        },
      },
    });
    if (!existing) {
      throw new NotFoundException('User not found');
    }

    if (existing.adminMembership?.isActive && actorId !== id) {
      const actorRole = await this.getActorAdminRole(actorId);
      if (actorRole !== AdminRole.SUPER_ADMIN) {
        throw new ForbiddenException('Only SUPER_ADMIN can modify administrator accounts.');
      }
    }

    const data: Record<string, any> = {};

    if (dto.status !== undefined) {
      data.status = dto.status;
    }

    if (dto.firstName !== undefined) {
      data.firstName = dto.firstName.trim() || null;
    }

    if (dto.lastName !== undefined) {
      data.lastName = dto.lastName.trim() || null;
    }

    if (dto.gender !== undefined) {
      data.gender = dto.gender.trim() || null;
    }

    if (dto.aadhaarNumber !== undefined) {
      const trimmedAadhaar = dto.aadhaarNumber.trim();
      if (!/^X{4}/i.test(trimmedAadhaar)) {
        data.aadhaarNumber = encryptAadhaar(trimmedAadhaar);
      }
    }

    if (dto.email !== undefined) {
      const cleanEmail = dto.email.trim().toLowerCase();
      if (cleanEmail) {
        if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(cleanEmail)) {
          throw new BadRequestException('Invalid email address format.');
        }
        const dupEmail = await this.prisma.user.findUnique({ where: { email: cleanEmail } });
        if (dupEmail && dupEmail.id !== id) {
          throw new ConflictException('This email address is already registered to another user.');
        }
        data.email = cleanEmail;
      } else {
        data.email = null;
      }
    }

    if (dto.phone !== undefined) {
      const cleanPhoneInput = dto.phone.trim();
      if (!cleanPhoneInput) {
        throw new BadRequestException('Phone number cannot be empty.');
      }
      const normalizedPhone = normalizePhone(cleanPhoneInput);
      const dupPhone = await this.prisma.user.findUnique({ where: { phone: normalizedPhone } });
      if (dupPhone && dupPhone.id !== id) {
        throw new ConflictException('This phone number is already registered to another user.');
      }
      data.phone = normalizedPhone;
    }

    if (dto.newPassword && dto.newPassword.trim().length > 0) {
      if (dto.newPassword.trim().length < 8) {
        throw new BadRequestException('New password must be at least 8 characters long.');
      }
      data.passwordHash = await argon2.hash(dto.newPassword.trim());
    }

    const now = new Date();
    if (dto.mobileVerified !== undefined) {
      data.mobileVerifiedAt = dto.mobileVerified ? existing.mobileVerifiedAt ?? now : null;
    }
    if (dto.emailVerified !== undefined) {
      data.emailVerifiedAt = dto.emailVerified ? existing.emailVerifiedAt ?? now : null;
    }
    if (dto.identityVerified !== undefined) {
      data.identityVerifiedAt = dto.identityVerified ? existing.identityVerifiedAt ?? now : null;
    }

    if (Object.keys(data).length === 0) {
      return this.findOne(id);
    }

    await this.prisma.$transaction(async (tx) => {
      await tx.user.update({
        where: { id },
        data,
      });

      // If deactivated or password changed, revoke all active refresh sessions
      if ((dto.status && dto.status !== UserStatus.ACTIVE) || data.passwordHash) {
        await tx.refreshSession.updateMany({
          where: { userId: id, revokedAt: null },
          data: { revokedAt: new Date() },
        });
      }

      const beforeSafe = {
        status: existing.status,
        firstName: existing.firstName,
        lastName: existing.lastName,
        email: existing.email,
        phone: existing.phone,
        gender: existing.gender,
        aadhaarNumber: maskAadhaar(existing.aadhaarNumber),
      };
      const afterSafe = { ...data };
      if (afterSafe.passwordHash) {
        afterSafe.passwordHash = '[REDACTED]';
      }
      if (afterSafe.aadhaarNumber !== undefined) {
        afterSafe.aadhaarNumber = maskAadhaar(afterSafe.aadhaarNumber);
      }

      await this.auditService.log(
        actorId,
        dto.status && Object.keys(data).length === 1 ? 'USER_STATUS_CHANGED' : 'USER_UPDATED',
        'User',
        id,
        null,
        beforeSafe,
        afterSafe,
        tx,
      );
    });

    if ((dto.status && dto.status !== UserStatus.ACTIVE) || data.passwordHash) {
      await this.authService?.revokeAllUserAccessTokens(id);
    }

    return this.findOne(id);
  }

  async deleteUser(actorId: string, id: string) {
    if (actorId === id) {
      throw new BadRequestException('You cannot delete your own admin account.');
    }

    const user = await this.prisma.user.findUnique({
      where: { id },
      include: {
        adminMembership: {
          include: { role: { select: { name: true, isActive: true } } },
        },
      },
    });

    if (!user) {
      throw new NotFoundException('User not found');
    }

    if (user.adminMembership?.isActive) {
      const actorRole = await this.getActorAdminRole(actorId);
      if (actorRole !== AdminRole.SUPER_ADMIN) {
        throw new ForbiddenException('Only SUPER_ADMIN can delete administrator accounts.');
      }
      if (user.adminMembership.role?.name === AdminRole.SUPER_ADMIN) {
        const otherSuperAdmins = await this.prisma.adminMembership.count({
          where: {
            userId: { not: id },
            isActive: true,
            role: { name: AdminRole.SUPER_ADMIN, isActive: true },
          },
        });
        if (otherSuperAdmins === 0) {
          throw new BadRequestException('Cannot delete the last active SUPER_ADMIN.');
        }
      }
    }

    return this.prisma.$transaction(async (tx) => {
      // 1. Delete dependent trial setups and claims if any
      await tx.trialClaim.deleteMany({ where: { userId: id } });
      await tx.trialSetup.deleteMany({ where: { userId: id } });

      // 2. Clear user reference from orders so orders remain for accounting/history
      await tx.order.updateMany({
        where: { userId: id },
        data: { userId: null },
      });

      // 3. Clear refresh sessions
      await tx.refreshSession.deleteMany({ where: { userId: id } });

      // 4. Delete user (OrganizationMember and AdminMembership cascade automatically)
      const deletedUser = await tx.user.delete({
        where: { id },
      });

      // 5. Log audit entry
      await this.auditService.log(
        actorId,
        'USER_DELETED',
        'User',
        id,
        {
          deletedEmail: user.email,
          deletedPhone: user.phone,
          deletedName: `${user.firstName || ''} ${user.lastName || ''}`.trim(),
        },
        {
          id: user.id,
          email: user.email,
          phone: user.phone,
          firstName: user.firstName,
          lastName: user.lastName,
          status: user.status,
        },
        null,
        tx,
      );

      return { success: true, id: deletedUser.id };
    });
  }
}
