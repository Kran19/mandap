import { Injectable, Inject, Logger, BadRequestException, ConflictException } from '@nestjs/common';
import { PrismaService } from '../../prisma.service.js';
import type { PaymentProvider } from '../providers/payment-provider.interface.js';
import { PaymentsService } from './payments.service.js';
import { SubscriptionsService } from './subscriptions.service.js';
import { SubscriptionStatus } from '@prisma/client';
import * as crypto from 'crypto';

@Injectable()
export class WebhooksService {
  private readonly logger = new Logger(WebhooksService.name);

  constructor(
    private prisma: PrismaService,
    private paymentsService: PaymentsService,
    private subscriptionsService: SubscriptionsService,
    @Inject('PAYMENT_PROVIDER') private paymentProvider: PaymentProvider
  ) {}

  async processWebhook(
    signature: string,
    rawBody: Buffer,
    providerEventId: string,
    eventType: string
  ) {
    // 1. Verify Signature
    const isValid = this.paymentProvider.verifyWebhookSignature(rawBody.toString('utf8'), signature);
    if (!isValid) {
      this.logger.warn(`Invalid webhook signature from ${this.paymentProvider.name}`);
      throw new BadRequestException('Invalid webhook signature');
    }

    const payloadString = rawBody.toString('utf8');
    const payloadHash = crypto.createHash('sha256').update(payloadString).digest('hex');
    let payloadJson: any;
    try {
      payloadJson = JSON.parse(payloadString);
    } catch {
      throw new BadRequestException('Invalid JSON payload');
    }

    // 2. Idempotency Check
    const existingEvent = await this.prisma.webhookEvent.findUnique({
      where: {
        provider_eventId: {
          provider: this.paymentProvider.name,
          eventId: providerEventId,
        },
      },
    });

    if (existingEvent) {
      if (existingEvent.payloadHash !== payloadHash) {
        this.logger.error(`Webhook payload mismatch for event ${providerEventId}. Possible tampering or collision.`);
        throw new ConflictException('Conflicting webhook payload');
      }

      if (existingEvent.status === 'PROCESSED') {
        this.logger.log(`Webhook event ${providerEventId} already processed.`);
        return; // Idempotent success
      }

      if (existingEvent.status === 'PENDING') {
        this.logger.warn(`Webhook event ${providerEventId} is currently being processed. Ignoring duplicate delivery.`);
        // Returning 409 to trigger provider's retry if it's a genuine race condition where the first fails.
        throw new ConflictException('Webhook currently processing');
      }
      
      // If FAILED, atomically claim FAILED -> PENDING to prevent concurrent retries
      const claimed = await this.prisma.webhookEvent.updateMany({
        where: {
          provider: this.paymentProvider.name,
          eventId: providerEventId,
          status: 'FAILED',
        },
        data: { status: 'PENDING' },
      });
      if (claimed.count === 0) {
        throw new ConflictException('Webhook currently processing');
      }
    } else {
      // Atomically create new event
      try {
        await this.prisma.webhookEvent.create({
          data: {
            provider: this.paymentProvider.name,
            eventId: providerEventId,
            eventType,
            payloadHash,
            payload: payloadJson,
            status: 'PENDING',
          },
        });
      } catch (err: any) {
        if (err?.code === 'P2002') {
          throw new ConflictException('Webhook currently processing');
        }
        throw err;
      }
    }

    // 3. Process Event
    try {
      await this.prisma.webhookEvent.update({
        where: { provider_eventId: { provider: this.paymentProvider.name, eventId: providerEventId } },
        data: {
          attempts: { increment: 1 },
          lastAttemptAt: new Date(),
        },
      });

      await this.handleProviderEvent(eventType, payloadJson);

      // 4. Mark PROCESSED
      await this.prisma.webhookEvent.update({
        where: { provider_eventId: { provider: this.paymentProvider.name, eventId: providerEventId } },
        data: {
          status: 'PROCESSED',
          processedAt: new Date(),
          lastError: null,
        },
      });
    } catch (error: any) {
      this.logger.error(`Failed to process webhook ${providerEventId}: ${error.message}`);
      // Mark FAILED
      await this.prisma.webhookEvent.update({
        where: { provider_eventId: { provider: this.paymentProvider.name, eventId: providerEventId } },
        data: {
          status: 'FAILED',
          lastError: error.message || 'Unknown error',
        },
      });
      // Throw to ensure Razorpay considers it a failure and retries
      throw new BadRequestException('Failed to process webhook');
    }
  }

  private async handleProviderEvent(eventType: string, payload: any) {
    switch (eventType) {
      case 'payment.captured': {
        const paymentEntity = payload.payload?.payment?.entity;
        const providerOrderId = paymentEntity?.order_id;
        const providerPaymentId = paymentEntity?.id;
        if (providerOrderId && providerPaymentId) {
          const amountPaise =
            typeof paymentEntity.amount === 'number' ? paymentEntity.amount : undefined;
          const currency =
            typeof paymentEntity.currency === 'string' ? paymentEntity.currency : undefined;
          await this.paymentsService.finalizeCapturedPayment(
            providerOrderId,
            providerPaymentId,
            undefined,
            amountPaise,
            currency,
          );
        }
        break;
      }
      
      case 'payment.failed': {
        const paymentEntity = payload.payload?.payment?.entity;
        if (!paymentEntity) throw new BadRequestException('Malformed payment.failed payload');
        
        await this.paymentsService.handlePaymentFailed(
          paymentEntity.order_id,
          paymentEntity.id,
          paymentEntity.error_code,
          paymentEntity.error_description
        );
        break;
      }

      case 'subscription.authenticated': {
        const subscriptionEntity = payload.payload?.subscription?.entity;
        if (!subscriptionEntity) throw new BadRequestException('Malformed subscription.authenticated payload');

        const startAtUnix =
          typeof subscriptionEntity.start_at === 'number' ? subscriptionEntity.start_at : undefined;
        // This establishes the trial when mandate is authorized, bounded by Razorpay start_at
        await this.prisma.$transaction(async (tx) => {
          await this.subscriptionsService.establishTrial(
            tx,
            subscriptionEntity.id,
            undefined,
            startAtUnix,
          );
        });
        break;
      }

      case 'subscription.activated': {
        const subscriptionEntity = payload.payload?.subscription?.entity;
        if (!subscriptionEntity?.id) throw new BadRequestException('Malformed subscription.activated payload');
        await this.prisma.$transaction(async (tx) => {
          await this.subscriptionsService.handleProviderActivatedOrCharged(
            tx,
            subscriptionEntity.id,
            'ACTIVATED',
            typeof subscriptionEntity.current_end === 'number' ? subscriptionEntity.current_end : undefined,
          );
        });
        this.logger.log(`Subscription ${subscriptionEntity.id} activated`);
        break;
      }

      case 'subscription.charged': {
        const subscriptionEntity = payload.payload?.subscription?.entity;
        if (!subscriptionEntity?.id) throw new BadRequestException('Malformed subscription.charged payload');
        await this.prisma.$transaction(async (tx) => {
          await this.subscriptionsService.handleProviderActivatedOrCharged(
            tx,
            subscriptionEntity.id,
            'RENEWED',
            typeof subscriptionEntity.current_end === 'number' ? subscriptionEntity.current_end : undefined,
          );
        });
        this.logger.log(`Subscription ${subscriptionEntity.id} charged/renewed`);
        break;
      }

      case 'subscription.halted': {
        const subscriptionEntity = payload.payload?.subscription?.entity;
        if (!subscriptionEntity?.id) throw new BadRequestException('Malformed subscription.halted payload');
        await this.prisma.$transaction(async (tx) => {
          const sub = await tx.subscription.findUnique({
            where: { providerSubscriptionId: subscriptionEntity.id },
          });
          if (
            sub &&
            (sub.status === SubscriptionStatus.ACTIVE || sub.status === SubscriptionStatus.TRIALING)
          ) {
            await this.subscriptionsService.markPastDue(tx, sub.id);
          }
        });
        break;
      }

      case 'subscription.cancelled': {
        const subscriptionEntity = payload.payload?.subscription?.entity;
        if (!subscriptionEntity?.id) throw new BadRequestException('Malformed subscription.cancelled payload');
        await this.prisma.$transaction(async (tx) => {
          const sub = await tx.subscription.findUnique({
            where: { providerSubscriptionId: subscriptionEntity.id },
          });
          if (sub) {
            await this.subscriptionsService.cancel(tx, sub.id);
          }
        });
        break;
      }

      case 'refund.processed':
      case 'payment.refunded': {
        const refundEntity = payload.payload?.refund?.entity;
        const paymentEntity = payload.payload?.payment?.entity;
        const providerPaymentId = refundEntity?.payment_id || paymentEntity?.id;
        const providerRefundId = refundEntity?.id || `${providerPaymentId}_full_refund`;
        const amountPaise =
          typeof refundEntity?.amount === 'number'
            ? refundEntity.amount
            : typeof paymentEntity?.amount_refunded === 'number'
            ? paymentEntity.amount_refunded
            : undefined;
        if (providerPaymentId) {
          await this.paymentsService.handleProviderRefund(
            providerPaymentId,
            providerRefundId,
            amountPaise,
          );
        }
        break;
      }

      // Ignore unsupported events safely
      default:
        this.logger.log(`Ignoring unsupported webhook event: ${eventType}`);
        break;
    }
  }
}
