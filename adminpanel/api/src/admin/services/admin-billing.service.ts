import { BadRequestException, Injectable, NotFoundException } from '@nestjs/common';
import { PrismaService } from '../../prisma.service.js';
import { AdminAuditService } from './admin-audit.service.js';
import { AdminBillingQueryDto, AdminRefundDto, AdminExtendSubscriptionDto } from '../dto/admin-billing.dto.js';
import { RefundsService } from '../../billing/services/refunds.service.js';
import { SubscriptionsService } from '../../billing/services/subscriptions.service.js';
import { AppSettingsService } from '../../billing/services/app-settings.service.js';
import { addIstCalendarDays, resolveSubscriptionSummary } from '../../billing/utils/ist-trial.util.js';

@Injectable()
export class AdminBillingService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly auditService: AdminAuditService,
    private readonly refundsService: RefundsService,
    private readonly subscriptionsService: SubscriptionsService,
    private readonly appSettingsService: AppSettingsService,
  ) {}

  async findAllSubscriptions(actorId: string, query: AdminBillingQueryDto) {
    const { page = 1, limit = 20, search, status, skip } = query;
    const defaultFreeTrialDays = await this.appSettingsService.getDefaultFreeTrialDays();
    const where: any = {};
    if (status) {
      where.status = status;
    }
    if (search) {
      const trimmed = search.trim();
      const digits = trimmed.replace(/[^0-9]/g, '');
      where.OR = [
        { providerSubscriptionId: { contains: trimmed, mode: 'insensitive' } },
        { organization: { name: { contains: trimmed, mode: 'insensitive' } } },
        {
          organization: {
            members: {
              some: {
                user: {
                  OR: [
                    { email: { contains: trimmed, mode: 'insensitive' } },
                    { firstName: { contains: trimmed, mode: 'insensitive' } },
                    { lastName: { contains: trimmed, mode: 'insensitive' } },
                    { phone: { contains: trimmed, mode: 'insensitive' } },
                    ...(digits.length >= 4 ? [{ phone: { contains: digits } }] : []),
                  ],
                },
              },
            },
          },
        },
      ];
    }
    const [rawSubs, total] = await Promise.all([
      this.prisma.subscription.findMany({
        where,
        skip,
        take: limit,
        orderBy: { updatedAt: 'desc' },
        include: {
          plan: true,
          organization: {
            include: {
              members: {
                orderBy: [{ role: 'asc' }, { createdAt: 'asc' }],
                include: {
                  user: {
                    select: {
                      id: true,
                      firstName: true,
                      lastName: true,
                      email: true,
                      phone: true,
                      createdAt: true,
                    },
                  },
                },
              },
            },
          },
        },
      }),
      this.prisma.subscription.count({ where }),
    ]);

    const data = rawSubs.map((sub) => {
      const owner = sub.organization?.members?.[0]?.user ?? null;
      const summary = resolveSubscriptionSummary({
        userCreatedAt: owner?.createdAt ?? sub.createdAt,
        organizationId: sub.organizationId,
        organizationName: sub.organization?.name ?? null,
        defaultFreeTrialDays,
        subscription: sub,
      });

      return {
        ...sub,
        ownerUser: owner,
        computedStatus: summary.subscriptionStatus,
        remainingDays: summary.remainingDays,
        isFreeTrial: summary.isFreeTrial,
      };
    });

    return { data, meta: { total, page, limit } };
  }

  async extendSubscription(actorId: string, subscriptionId: string, dto: AdminExtendSubscriptionDto) {
    const sub = await this.prisma.subscription.findUnique({
      where: { id: subscriptionId },
      include: {
        organization: {
          include: {
            members: {
              orderBy: [{ role: 'asc' }, { createdAt: 'asc' }],
              include: { user: { select: { id: true, phone: true, createdAt: true } } },
            },
          },
        },
      },
    });
    if (!sub) throw new NotFoundException('Subscription not found');

    const mode = dto.mode ?? 'add';
    if (mode === 'add' && (dto.days === undefined || dto.days < 1)) {
      throw new BadRequestException('days must be at least 1 when adding days.');
    }

    let exactEndDate: Date | undefined;
    if (mode === 'set_end_date' && dto.exactEndDate) {
      if (/^\d{4}-\d{2}-\d{2}$/.test(dto.exactEndDate.trim())) {
        const parsedDay = new Date(`${dto.exactEndDate.trim()}T12:00:00.000+05:30`);
        exactEndDate = addIstCalendarDays(parsedDay, 1);
      } else {
        exactEndDate = new Date(dto.exactEndDate);
      }
      if (isNaN(exactEndDate.getTime())) {
        throw new BadRequestException('Invalid exactEndDate format.');
      }
    }

    const owner = sub.organization?.members?.[0]?.user;
    const defaultFreeTrialDays = await this.appSettingsService.getDefaultFreeTrialDays();

    return this.prisma.$transaction(async (tx) => {
      const { before, after } = await this.subscriptionsService.manageOrganizationSubscription(tx, {
        organizationId: sub.organizationId,
        userCreatedAt: owner?.createdAt ?? sub.createdAt,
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
        'SUBSCRIPTION_EXTENDED',
        'Subscription',
        after.id,
        {
          organizationId: sub.organizationId,
          targetUserId: owner?.id ?? null,
          phone: owner?.phone ?? null,
          mode,
          daysAdded: dto.days ?? 0,
          reason: dto.reason ?? null,
        },
        before,
        after,
        tx,
      );

      return after;
    });
  }

  async findOneSubscription(actorId: string, id: string) {
    const sub = await this.prisma.subscription.findUnique({
      where: { id },
      include: { organization: true, plan: true, events: { orderBy: { createdAt: 'desc' } } }
    });
    if (!sub) throw new NotFoundException('Subscription not found');
    return sub;
  }

  async findAllOrders(actorId: string, query: AdminBillingQueryDto) {
    const { page = 1, limit = 20, search, status, skip } = query;
    const where: any = {};
    if (status) where.status = status;
    if (search) {
      const trimmed = search.trim();
      const digits = trimmed.replace(/[^0-9]/g, '');
      where.OR = [
        { orderNumber: { contains: trimmed, mode: 'insensitive' } },
        { providerOrderId: { contains: trimmed, mode: 'insensitive' } },
        { organization: { name: { contains: trimmed, mode: 'insensitive' } } },
        { user: { email: { contains: trimmed, mode: 'insensitive' } } },
        { user: { firstName: { contains: trimmed, mode: 'insensitive' } } },
        { user: { lastName: { contains: trimmed, mode: 'insensitive' } } },
        { user: { phone: { contains: trimmed, mode: 'insensitive' } } },
        ...(digits.length >= 4 ? [{ user: { phone: { contains: digits } } }] : []),
      ];
    }
    const [data, total] = await Promise.all([
      this.prisma.order.findMany({
        where, skip, take: limit, orderBy: { createdAt: 'desc' },
        include: {
          organization: true,
          user: { select: { id: true, firstName: true, lastName: true, email: true, phone: true } },
          items: true,
          payments: true,
        }
      }),
      this.prisma.order.count({ where }),
    ]);
    return { data, meta: { total, page, limit } };
  }

  async findOneOrder(actorId: string, id: string) {
    const order = await this.prisma.order.findUnique({
      where: { id },
      include: {
        organization: true,
        user: {
          select: { id: true, firstName: true, lastName: true, email: true, phone: true, status: true },
        },
        items: true,
        payments: true,
      },
    });
    if (!order) throw new NotFoundException('Order not found');
    return order;
  }

  async findAllPayments(actorId: string, query: AdminBillingQueryDto) {
    const { page = 1, limit = 20, search, status, skip } = query;
    const where: any = {};
    if (status) where.status = status;
    if (search) {
      const trimmed = search.trim();
      const digits = trimmed.replace(/[^0-9]/g, '');
      where.OR = [
        { providerPaymentId: { contains: trimmed, mode: 'insensitive' } },
        { providerOrderId: { contains: trimmed, mode: 'insensitive' } },
        { organization: { name: { contains: trimmed, mode: 'insensitive' } } },
        { order: { orderNumber: { contains: trimmed, mode: 'insensitive' } } },
        { order: { user: { phone: { contains: trimmed, mode: 'insensitive' } } } },
        { order: { user: { email: { contains: trimmed, mode: 'insensitive' } } } },
        { order: { user: { firstName: { contains: trimmed, mode: 'insensitive' } } } },
        ...(digits.length >= 4 ? [{ order: { user: { phone: { contains: digits } } } }] : []),
      ];
    }
    const [data, total] = await Promise.all([
      this.prisma.payment.findMany({
        where, skip, take: limit, orderBy: { createdAt: 'desc' },
        include: {
          organization: true,
          order: {
            include: {
              user: { select: { id: true, firstName: true, lastName: true, email: true, phone: true } },
            },
          },
          refunds: true,
        }
      }),
      this.prisma.payment.count({ where }),
    ]);
    return { data, meta: { total, page, limit } };
  }

  async findOnePayment(actorId: string, id: string) {
    const payment = await this.prisma.payment.findUnique({
      where: { id },
      include: {
        organization: true,
        order: {
          include: {
            user: {
              select: { id: true, firstName: true, lastName: true, email: true, phone: true, status: true },
            },
          },
        },
        refunds: true,
      },
    });
    if (!payment) throw new NotFoundException('Payment not found');
    return payment;
  }

  async findAllRefunds(actorId: string, query: AdminBillingQueryDto) {
    const { page = 1, limit = 20, search, status, skip } = query;
    const where: any = {};
    if (status) where.status = status;
    if (search) {
      const trimmed = search.trim();
      where.OR = [
        { providerRefundId: { contains: trimmed, mode: 'insensitive' } },
        { reason: { contains: trimmed, mode: 'insensitive' } },
        { payment: { providerPaymentId: { contains: trimmed, mode: 'insensitive' } } },
        { payment: { organization: { name: { contains: trimmed, mode: 'insensitive' } } } },
      ];
    }
    const [data, total] = await Promise.all([
      this.prisma.refund.findMany({
        where, skip, take: limit, orderBy: { createdAt: 'desc' },
        include: {
          payment: {
            include: {
              organization: true,
              order: {
                include: {
                  user: { select: { id: true, firstName: true, lastName: true, email: true, phone: true } },
                },
              },
            },
          },
        }
      }),
      this.prisma.refund.count({ where }),
    ]);
    return { data, meta: { total, page, limit } };
  }

  async findOneRefund(actorId: string, id: string) {
    const refund = await this.prisma.refund.findUnique({
      where: { id },
      include: { payment: { include: { organization: true, order: true } } }
    });
    if (!refund) throw new NotFoundException('Refund not found');
    return refund;
  }

  async refundPayment(actorId: string, paymentId: string, dto: AdminRefundDto) {
    const refund = await this.refundsService.createRefund(actorId, paymentId, dto.amount, dto.reason);

    await this.auditService.log(
      actorId,
      'REFUND_CREATED',
      'Refund',
      refund.id,
      null,
      null,
      refund
    );

    return refund;
  }
}
