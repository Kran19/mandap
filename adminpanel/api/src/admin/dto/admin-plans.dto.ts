import { IsOptional, IsString, IsNumber, IsBoolean, IsArray, ValidateNested, Min } from 'class-validator';
import { Type } from 'class-transformer';
import { PaginationDto } from '../../common/dto/pagination.dto.js';

export class AdminPlanQueryDto extends PaginationDto {
  @IsOptional()
  @IsString()
  search?: string;
  
  @IsOptional()
  @IsString()
  status?: string;
}

export class AdminPlanFeatureDto {
  @IsString()
  featureKey: string;

  @IsOptional()
  @IsBoolean()
  enabled?: boolean;
}

export class AdminPlanLimitDto {
  @IsString()
  key: string;

  @IsNumber()
  limit: number;
}

export class AdminCreatePlanDto {
  @IsString()
  name: string;

  @IsString()
  slug: string;

  @IsOptional()
  @IsString()
  description?: string;

  @IsOptional()
  @Type(() => Number)
  @IsNumber()
  @Min(0)
  monthlyPrice?: number;

  @IsOptional()
  @Type(() => Number)
  @IsNumber()
  @Min(0)
  yearlyPrice?: number;

  @IsOptional()
  @Type(() => Number)
  @IsNumber()
  @Min(0)
  monthlyCompareAtPrice?: number | null;

  @IsOptional()
  @Type(() => Number)
  @IsNumber()
  @Min(0)
  yearlyCompareAtPrice?: number | null;

  @IsOptional()
  @IsString()
  yearlyBadgeText?: string | null;

  @IsOptional()
  @Type(() => Number)
  @IsNumber()
  @Min(0)
  trialDays?: number | null;

  @IsOptional()
  @IsString()
  monthlyProviderPlanId?: string | null;

  @IsOptional()
  @IsString()
  yearlyProviderPlanId?: string | null;

  @IsOptional()
  @IsString()
  currency?: string;

  @IsOptional()
  @IsString()
  status?: string;

  @IsOptional()
  @IsArray()
  @ValidateNested({ each: true })
  @Type(() => AdminPlanFeatureDto)
  features?: AdminPlanFeatureDto[];

  @IsOptional()
  @IsArray()
  @ValidateNested({ each: true })
  @Type(() => AdminPlanLimitDto)
  limits?: AdminPlanLimitDto[];
}

export class AdminUpdatePlanDto {
  @IsOptional()
  @IsString()
  name?: string;

  @IsOptional()
  @IsString()
  description?: string;

  @IsOptional()
  @Type(() => Number)
  @IsNumber()
  @Min(0)
  monthlyPrice?: number;

  @IsOptional()
  @Type(() => Number)
  @IsNumber()
  @Min(0)
  yearlyPrice?: number;

  @IsOptional()
  @Type(() => Number)
  @IsNumber()
  @Min(0)
  monthlyCompareAtPrice?: number | null;

  @IsOptional()
  @Type(() => Number)
  @IsNumber()
  @Min(0)
  yearlyCompareAtPrice?: number | null;

  @IsOptional()
  @IsString()
  yearlyBadgeText?: string | null;

  @IsOptional()
  @Type(() => Number)
  @IsNumber()
  @Min(0)
  trialDays?: number | null;

  @IsOptional()
  @IsString()
  monthlyProviderPlanId?: string | null;

  @IsOptional()
  @IsString()
  yearlyProviderPlanId?: string | null;

  @IsOptional()
  @IsString()
  currency?: string;

  @IsOptional()
  @IsString()
  status?: string;

  @IsOptional()
  @IsArray()
  @ValidateNested({ each: true })
  @Type(() => AdminPlanFeatureDto)
  features?: AdminPlanFeatureDto[];

  @IsOptional()
  @IsArray()
  @ValidateNested({ each: true })
  @Type(() => AdminPlanLimitDto)
  limits?: AdminPlanLimitDto[];
}
