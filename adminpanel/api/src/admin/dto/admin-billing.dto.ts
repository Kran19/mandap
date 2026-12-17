import { IsOptional, IsString, IsInt, Min, Max, IsNumber, IsEnum, IsIn } from 'class-validator';
import { Type } from 'class-transformer';
import { SubscriptionStatus } from '@prisma/client';

export class AdminBillingQueryDto {
  @IsOptional()
  @Type(() => Number)
  @IsInt()
  @Min(1)
  page?: number = 1;

  @IsOptional()
  @Type(() => Number)
  @IsInt()
  @Min(1)
  @Max(100)
  limit?: number = 10;

  @IsOptional()
  @IsString()
  search?: string;

  @IsOptional()
  @IsString()
  status?: string;

  get skip(): number {
    return ((this.page || 1) - 1) * (this.limit || 10);
  }
}

export class AdminRefundDto {
  @Type(() => Number)
  @IsNumber()
  @Min(0.01)
  amount: number;

  @IsOptional()
  @IsString()
  reason?: string;
}

export class AdminExtendSubscriptionDto {
  @IsOptional()
  @IsIn(['add', 'set_days', 'set_end_date', 'set_status'])
  mode?: 'add' | 'set_days' | 'set_end_date' | 'set_status';

  @IsOptional()
  @Type(() => Number)
  @IsInt()
  @Min(0)
  @Max(3650)
  days?: number;

  @IsOptional()
  @IsString()
  exactEndDate?: string;

  @IsOptional()
  @IsEnum(SubscriptionStatus)
  status?: SubscriptionStatus;

  @IsOptional()
  @IsString()
  planId?: string;

  @IsOptional()
  @IsString()
  reason?: string;
}
