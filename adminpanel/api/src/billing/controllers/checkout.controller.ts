import { Controller, Post, Body, Param, UseGuards, Request } from '@nestjs/common';
import { IsIn, IsNotEmpty, IsString } from 'class-validator';
import { OrdersService } from '../services/orders.service.js';
import { PaymentsService } from '../services/payments.service.js';
import { JwtAuthGuard } from '../../auth/guards/jwt-auth.guard.js';
import { OrgRoleGuard, RequireOrgRole } from '../../auth/guards/org-role.guard.js';
import { MembershipRole } from '@prisma/client';

export class CreateCheckoutOrderDto {
  @IsString()
  @IsNotEmpty()
  planSlug!: string;

  @IsIn(['monthly', 'yearly'])
  interval!: 'monthly' | 'yearly';
}

export class VerifyCheckoutPaymentDto {
  @IsString()
  @IsNotEmpty()
  providerOrderId!: string;

  @IsString()
  @IsNotEmpty()
  providerPaymentId!: string;

  @IsString()
  @IsNotEmpty()
  signature!: string;
}

@Controller('billing/checkout')
@UseGuards(JwtAuthGuard, OrgRoleGuard)
export class CheckoutController {
  constructor(
    private readonly ordersService: OrdersService,
    private readonly paymentsService: PaymentsService
  ) {}

  @Post(':organizationId/order')
  @RequireOrgRole(MembershipRole.OWNER) // Only OWNER has billing authority
  async createCheckoutOrder(
    @Request() req: any,
    @Param('organizationId') organizationId: string,
    @Body() dto: CreateCheckoutOrderDto,
  ) {
    return this.ordersService.createCheckoutOrder(
      organizationId,
      req.user.id,
      dto.planSlug,
      dto.interval,
    );
  }

  @Post(':orgId/verify')
  @RequireOrgRole(MembershipRole.OWNER)
  async verifyPayment(
    @Param('orgId') organizationId: string,
    @Body() dto: VerifyCheckoutPaymentDto,
  ) {
    // Server-side verification scoped to the organization owning the order
    const payment = await this.paymentsService.verifyClientPayment(
      dto.providerOrderId,
      dto.providerPaymentId,
      dto.signature,
      organizationId,
    );
    return { success: true, payment };
  }
}
