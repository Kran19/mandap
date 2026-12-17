import { describe, expect, it, vi } from 'vitest';
import { OrderStatus, PaymentStatus } from '@prisma/client';
import { PaymentsService } from './payments.service.js';

describe('PaymentsService.handlePaymentFailed', () => {
  it('does not overwrite an already PAID order back to FAILED on a late payment.failed event', async () => {
    const orderUpdateMock = vi.fn();
    const paymentUpsertMock = vi.fn();
    const prisma: any = {
      order: {
        findUnique: vi.fn().mockResolvedValue({
          id: 'ord-1',
          organizationId: 'org-1',
          totalAmount: 1199,
          currency: 'INR',
          status: OrderStatus.PAID,
          items: [],
        }),
      },
      $transaction: vi.fn(async (cb: any) =>
        cb({
          $queryRaw: vi.fn().mockResolvedValue([{ id: 'ord-1', status: OrderStatus.PAID }]),
          payment: {
            findUnique: vi.fn().mockResolvedValue(null),
            upsert: paymentUpsertMock,
          },
          order: { update: orderUpdateMock },
          subscription: { findFirst: vi.fn() },
        }),
      ),
    };

    const service = new PaymentsService(
      prisma,
      {} as any,
      { name: 'razorpay' } as any,
    );

    await service.handlePaymentFailed('rzp_ord_1', 'pay_failed_1', 'BAD_REQUEST', 'Failed');

    expect(paymentUpsertMock).toHaveBeenCalledWith(
      expect.objectContaining({
        where: { providerPaymentId: 'pay_failed_1' },
        create: expect.objectContaining({ status: PaymentStatus.FAILED }),
      }),
    );
    expect(orderUpdateMock).not.toHaveBeenCalled();
  });
});
