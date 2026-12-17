import { Injectable, Inject, BadRequestException, ForbiddenException, Logger } from '@nestjs/common';
import { PrismaService } from '../../prisma.service.js';
import type { PaymentProvider } from '../providers/payment-provider.interface.js';
import { SubscriptionsService } from './subscriptions.service.js';
import { OrderStatus, PaymentStatus, SubscriptionStatus } from '@prisma/client';

@Injectable()
export class PaymentsService {
  private readonly logger = new Logger(PaymentsService.name);

  constructor(
    private prisma: PrismaService,
    private subscriptionsService: SubscriptionsService,
    @Inject('PAYMENT_PROVIDER') private paymentProvider: PaymentProvider
  ) {}

  /**
   * Verifies the client's payment signature and triggers finalization if valid.
   */
  async verifyClientPayment(
    providerOrderId: string,
    providerPaymentId: string,
    signature: string,
    organizationId?: string,
  ) {
    const isValid = this.paymentProvider.verifyPayment({ providerOrderId, providerPaymentId, signature });
    if (!isValid) {
      this.logger.warn(`Invalid payment signature for order ${providerOrderId}`);
      throw new BadRequestException('Invalid payment signature');
    }

    const order = await this.prisma.order.findUnique({
      where: { providerOrderId },
    });
    if (!order) {
      throw new BadRequestException('Order not found');
    }
    if (organizationId && order.organizationId !== organizationId) {
      throw new ForbiddenException('Order does not belong to this organization');
    }

    if (typeof this.paymentProvider.fetchPayment === 'function') {
      try {
        const providerPayment = await this.paymentProvider.fetchPayment(providerPaymentId);
        if (providerPayment.orderId && providerPayment.orderId !== providerOrderId) {
          throw new BadRequestException('Payment does not match order');
        }
        if (providerPayment.status !== 'captured') {
          throw new BadRequestException(`Payment is not captured (status: ${providerPayment.status})`);
        }
        const expectedAmountPaise = Math.round(Number(order.totalAmount) * 100);
        if (
          providerPayment.amount !== expectedAmountPaise ||
          providerPayment.currency !== order.currency
        ) {
          throw new BadRequestException('Payment amount or currency mismatch');
        }
      } catch (err: any) {
        if (err instanceof BadRequestException) {
          throw err;
        }
        if (process.env.NODE_ENV === 'production') {
          throw err;
        }
        this.logger.warn(`Skipping provider fetchPayment check in non-production: ${err?.message || err}`);
      }
    }

    return this.finalizeCapturedPayment(providerOrderId, providerPaymentId, organizationId);
  }

  /**
   * Idempotent method to finalize a captured payment.
   * Runs in a transaction to update Payment, Order, and activate Subscription.
   */
  async finalizeCapturedPayment(
    providerOrderId: string,
    providerPaymentId: string,
    organizationId?: string,
    expectedAmountPaise?: number,
    expectedCurrency?: string,
  ) {
    return this.prisma.$transaction(async (tx) => {
      // 1. Lock and fetch Order inside transaction to prevent concurrent finalization races
      if (typeof (tx as any).$queryRaw === 'function') {
        await tx.$queryRaw`SELECT id FROM "Order" WHERE "providerOrderId" = ${providerOrderId} FOR UPDATE`;
      }

      const order = await tx.order.findUnique({
        where: { providerOrderId },
        include: { items: true },
      });

      if (!order) {
        this.logger.error(`Order not found for providerOrderId ${providerOrderId}`);
        throw new BadRequestException('Order not found');
      }

      if (
        expectedAmountPaise !== undefined &&
        Math.round(Number(order.totalAmount) * 100) !== expectedAmountPaise
      ) {
        throw new BadRequestException('Captured payment amount does not match order total');
      }
      if (
        expectedCurrency !== undefined &&
        expectedCurrency.toUpperCase() !== order.currency.toUpperCase()
      ) {
        throw new BadRequestException('Captured payment currency does not match order currency');
      }

      if (organizationId && order.organizationId !== organizationId) {
        this.logger.warn(
          `Organization mismatch during payment verification: order ${providerOrderId} belongs to ${order.organizationId}, not ${organizationId}`,
        );
        throw new ForbiddenException('Order does not belong to this organization');
      }
      // 2. Idempotency check: has this payment already been captured successfully?
      const existingPayment = await tx.payment.findUnique({
        where: { providerPaymentId },
      });

      if (existingPayment) {
        if (existingPayment.status === PaymentStatus.SUCCESSFUL) {
          // Idempotent success
          return existingPayment;
        }
        
        // If it exists but is FAILED, we shouldn't blindly update it to SUCCESSFUL without checking provider.
        // But if we're here, it means we verified a successful signature or received a captured webhook.
        if (existingPayment.status !== PaymentStatus.PENDING) {
          this.logger.warn(`Conflicting payment transition for ${providerPaymentId}: ${existingPayment.status} -> SUCCESSFUL`);
          throw new BadRequestException('Conflicting payment state transition');
        }
      }

      // 3. Create or update Payment
      const payment = await tx.payment.upsert({
        where: { providerPaymentId },
        create: {
          organizationId: order.organizationId,
          orderId: order.id,
          provider: this.paymentProvider.name,
          providerPaymentId,
          providerOrderId,
          amount: order.totalAmount,
          currency: order.currency,
          status: PaymentStatus.SUCCESSFUL,
          paidAt: new Date(),
        },
        update: {
          status: PaymentStatus.SUCCESSFUL,
          paidAt: new Date(),
        },
      });

      // 4. Mark Order as PAID
      if (order.status !== OrderStatus.PAID) {
        await tx.order.update({
          where: { id: order.id },
          data: { status: OrderStatus.PAID },
        });
      }

      // 5. Activate Subscription (assuming the order item contains the plan info)
      // We parse the planId from the order context. 
      // Actually, we didn't save planId on the order. Let's extract it.
      // Wait, OrdersService didn't save planId directly on Order. We should find the plan by checking the description or saving it in metadata.
      // For robust implementation, we should fetch it or pass it.
      // Let's assume we update OrdersService to save planId in `metadata` of the OrderItem.
      const orderItem = order.items[0];
      const metadata = typeof orderItem.metadata === 'string' ? JSON.parse(orderItem.metadata) : (orderItem.metadata as any);
      if (!metadata || !metadata.planId) {
        throw new BadRequestException('Order missing plan details');
      }

      const interval = metadata.interval === 'yearly' ? 'yearly' : 'monthly';
      await this.subscriptionsService.activateSubscription(
        tx,
        order.organizationId,
        metadata.planId,
        this.paymentProvider.name,
        `sub_${order.id}`, // Derive a unique providerSubscriptionId if provider doesn't have subscriptions
        interval,
      );

      return payment;
    });
  }

  async handlePaymentFailed(providerOrderId: string, providerPaymentId: string, errorCode: string, errorDescription: string) {
    const order = await this.prisma.order.findUnique({
      where: { providerOrderId },
      include: { items: true },
    });

    if (!order) return;

    await this.prisma.$transaction(async (tx) => {
      const lockedOrders = await tx.$queryRaw<Array<{ id: string; status: OrderStatus }>>`
        SELECT id, status FROM "Order" WHERE id = ${order.id} FOR UPDATE
      `;
      const lockedOrderStatus = lockedOrders[0]?.status ?? order.status;

      const existingPayment = await tx.payment.findUnique({
        where: { providerPaymentId },
      });

      if (existingPayment && existingPayment.status === PaymentStatus.SUCCESSFUL) {
        // We cannot mark a SUCCESSFUL payment as FAILED
        this.logger.warn(`Cannot transition SUCCESSFUL payment ${providerPaymentId} to FAILED`);
        return;
      }

      await tx.payment.upsert({
        where: { providerPaymentId },
        create: {
          organizationId: order.organizationId,
          orderId: order.id,
          provider: this.paymentProvider.name,
          providerPaymentId,
          providerOrderId,
          amount: order.totalAmount,
          currency: order.currency,
          status: PaymentStatus.FAILED,
          failureCode: errorCode,
          failureMessage: errorDescription,
        },
        update: {
          status: PaymentStatus.FAILED,
          failureCode: errorCode,
          failureMessage: errorDescription,
        },
      });

      if (lockedOrderStatus === OrderStatus.PAID) {
        this.logger.warn(`Ignoring late payment.failed webhook for already PAID order ${order.id}`);
        return;
      }

      await tx.order.update({
        where: { id: order.id },
        data: { status: OrderStatus.FAILED },
      });

      // Only mark the matching subscription PAST_DUE if this order is explicitly tied to its renewal
      const firstItemMeta = order.items?.[0]?.metadata as Record<string, any> | undefined;
      if (firstItemMeta?.isRenewal && firstItemMeta?.subscriptionId) {
        const activeSub = await tx.subscription.findFirst({
          where: {
            id: String(firstItemMeta.subscriptionId),
            organizationId: order.organizationId,
            status: 'ACTIVE',
          },
        });
        if (activeSub) {
          await this.subscriptionsService.markPastDue(tx, activeSub.id);
        }
      }
    });
  }

  async handleProviderRefund(
    providerPaymentId: string,
    providerRefundId: string,
    refundAmountPaise?: number,
  ) {
    await this.prisma.$transaction(async (tx) => {
      if (typeof (tx as any).$queryRaw === 'function') {
        await tx.$queryRaw`SELECT id FROM "Payment" WHERE "providerPaymentId" = ${providerPaymentId} FOR UPDATE`;
      }

      const payment = await tx.payment.findUnique({
        where: { providerPaymentId },
      });
      if (!payment) return;

      const paymentPaise = Math.round(Number(payment.amount.toString()) * 100);
      const effectivePaise =
        typeof refundAmountPaise === 'number' && Number.isFinite(refundAmountPaise) && refundAmountPaise > 0
          ? refundAmountPaise
          : paymentPaise;

      await tx.refund.upsert({
        where: { providerRefundId },
        create: {
          paymentId: payment.id,
          providerRefundId,
          amount: effectivePaise / 100,
          currency: payment.currency,
          status: 'PROCESSED',
          reason: 'Provider refund webhook',
        },
        update: {
          status: 'PROCESSED',
          amount: effectivePaise / 100,
        },
      });

      const processedRefunds = await tx.refund.findMany({
        where: { paymentId: payment.id, status: 'PROCESSED' },
        select: { amount: true },
      });
      const totalProcessedPaise = processedRefunds.reduce(
        (sum, r) => sum + Math.round(Number(r.amount.toString()) * 100),
        0,
      );

      const newStatus =
        totalProcessedPaise >= paymentPaise
          ? PaymentStatus.REFUNDED
          : PaymentStatus.PARTIALLY_REFUNDED;

      await tx.payment.update({
        where: { id: payment.id },
        data: { status: newStatus },
      });

      if (newStatus === PaymentStatus.REFUNDED) {
        if (payment.orderId) {
          await tx.order.update({
            where: { id: payment.orderId },
            data: { status: OrderStatus.REFUNDED },
          });
        }
        const activeSub = await tx.subscription.findFirst({
          where: {
            organizationId: payment.organizationId,
            status: { in: [SubscriptionStatus.ACTIVE, SubscriptionStatus.TRIALING] },
          },
          orderBy: { updatedAt: 'desc' },
        });
        if (activeSub) {
          await this.subscriptionsService.cancel(tx, activeSub.id);
        }
      }
    });
  }
}
