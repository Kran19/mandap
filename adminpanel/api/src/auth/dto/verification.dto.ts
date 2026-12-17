import { IsString, IsNotEmpty, IsOptional, MaxLength } from 'class-validator';

export class VerifyEmailDto {
  @IsString()
  @IsNotEmpty()
  token!: string;
}

export class SendOtpDto {
  @IsString()
  @IsNotEmpty()
  phone!: string;
}

export class VerifyOtpDto {
  @IsString()
  @IsNotEmpty()
  phone!: string;

  @IsString()
  @IsNotEmpty()
  code!: string;
}

export class VerifyIdentityDto {
  @IsString()
  @IsNotEmpty()
  identityReference!: string;
}

export class DeleteAccountRequestDto {
  @IsString()
  @IsNotEmpty()
  @MaxLength(200)
  identifier!: string;

  @IsOptional()
  @IsString()
  @MaxLength(1000)
  reason?: string;
}
