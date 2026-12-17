import { Injectable, Inject, BadRequestException, NotFoundException, ConflictException } from '@nestjs/common';
import { PrismaService } from '../../prisma.service.js';
import type { PaymentProvider } from '../providers/payment-provider.interface.js';
import { OrderStatus, PaymentStatus, SubscriptionStatus } from '@prisma/client';

@Injectable()
export class RefundsService {
  constructor(
    private prisma: PrismaService,
    @Inject('PAYMENT_PROVIDER') private paymentProvider: PaymentProvider
  ) {}

  async createRefund(actorId: string, paymentId: string, amount: number, reason?: string) {
    const requestedPaise = Math.round(amount * 100);
    if (!Number.isFinite(requestedPaise) || requestedPaise <= 0) {
      throw new BadRequestException('Refund amount must be greater than zero');
    }

    const reservation = await this.prisma.$transaction(async (tx) => {
      if (typeof (tx as any).$queryRaw === 'function') {
        await tx.$queryRaw`SELECT id FROM "Payment" WHERE id = ${paymentId} FOR UPDATE`;
      }

      const payment = await tx.payment.findUnique({
        where: { id: paymentId },
        include: { refunds: true },
      });

      if (!payment) throw new NotFoundException('Payment not found');
      if (
        payment.status !== PaymentStatus.SUCCESSFUL &&
        payment.status !== PaymentStatus.PARTIALLY_REFUNDED
      ) {
        throw new BadRequestException('Payment is not eligible for refund');
      }

      const paymentPaise = Math.round(Number(payment.amount.toString()) * 100);
      const existingRefundsPaise = payment.refunds
        .filter((r) => r.status === 'PROCESSED' || r.status === 'PENDING')
        .reduce((sum, r) => sum + Math.round(Number(r.amount.toString()) * 100), 0);

      const maxRefundablePaise = paymentPaise - existingRefundsPaise;
      if (requestedPaise > maxRefundablePaise) {
        throw new BadRequestException(
          `Cannot refund more than remaining captured amount. Max refundable: ${(maxRefundablePaise / 100).toFixed(2)}`,
        );
      }

      const pendingRefund = await tx.refund.create({
        data: {
          paymentId: payment.id,
          amount: requestedPaise / 100,
          currency: payment.currency,
          status: 'PENDING',
          reason,
        },
      });

      return {
        pendingRefund,
        payment,
        paymentPaise,
        existingRefundsPaise,
      };
    });

    // Call Provider outside DB lock
    let providerRefund;
    try {
      providerRefund = await this.paymentProvider.refundPayment({
        providerPaymentId: reservation.payment.providerPaymentId as string,
        amount: requestedPaise,
        currency: reservation.payment.currency,
        receiptId: `ref_${reservation.pendingRefund.id.slice(0, 16)}`,
      });
    } catch (e: any) {
      await this.prisma.refund.update({
        where: { id: reservation.pendingRefund.id },
        data: { status: 'FAILED' },
      }).catch(() => {});
      throw new ConflictException(`Provider refund failed: ${e.message}`);
    }

    return this.prisma.$transaction(async (tx) => {
      if (typeof (tx as any).$queryRaw === 'function') {
        await tx.$queryRaw`SELECT id FROM "Payment" WHERE id = ${reservation.payment.id} FOR UPDATE`;
      }

      const refund = await tx.refund.update({
        where: { id: reservation.pendingRefund.id },
        data: {
          providerRefundId: providerRefund.id,
          status: 'PROCESSED',
        },
      });

      const processedRefunds = await tx.refund.findMany({
        where: { paymentId: reservation.payment.id, status: 'PROCESSED' },
        select: { amount: true },
      });
      const totalProcessedPaise = processedRefunds.reduce(
        (sum, r) => sum + Math.round(Number(r.amount.toString()) * 100),
        0,
      );

      const newStatus =
        totalProcessedPaise >= reservation.paymentPaise
          ? PaymentStatus.REFUNDED
          : PaymentStatus.PARTIALLY_REFUNDED;
      await tx.payment.update({
        where: { id: reservation.payment.id },
        data: { status: newStatus },
      });

      if (newStatus === PaymentStatus.REFUNDED && reservation.payment.orderId) {
        await tx.order.update({
          where: { id: reservation.payment.orderId },
          data: { status: OrderStatus.REFUNDED },
        });
      }

      if (newStatus === PaymentStatus.REFUNDED && typeof tx.subscription?.findFirst === 'function') {
        const activeSub = await tx.subscription.findFirst({
          where: {
            organizationId: reservation.payment.organizationId,
            status: { in: [SubscriptionStatus.ACTIVE, SubscriptionStatus.TRIALING] },
          },
          orderBy: { updatedAt: 'desc' },
        });
        if (activeSub) {
          const prevStatus = activeSub.status;
          await tx.subscription.update({
            where: { id: activeSub.id },
            data: { status: SubscriptionStatus.CANCELLED, cancelledAt: new Date() },
          });
          if (typeof tx.subscriptionEvent?.create === 'function') {
            await tx.subscriptionEvent.create({
              data: {
                subscriptionId: activeSub.id,
                eventType: 'SUBSCRIPTION_CANCELLED_ON_REFUND',
                previousStatus: prevStatus,
                newStatus: SubscriptionStatus.CANCELLED,
              },
            });
          }
        }
      }

      return refund;
    });
  }
}
