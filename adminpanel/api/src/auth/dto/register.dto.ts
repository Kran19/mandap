import { IsEmail, IsNotEmpty, IsString, MinLength, MaxLength, IsOptional, Matches } from 'class-validator';

export class RegisterDto {
  @IsEmail({}, { message: 'Please provide a valid email address.' })
  @IsOptional()
  email?: string;

  @IsString()
  @IsNotEmpty()
  @MinLength(8, { message: 'Password must be at least 8 characters long.' })
  @MaxLength(64, { message: 'Password must not exceed 64 characters.' })
  password!: string;

  @IsString()
  @IsOptional()
  firstName?: string;

  @IsString()
  @IsOptional()
  lastName?: string;

  @IsString()
  @IsNotEmpty({ message: 'Phone number is required.' })
  phone!: string;

  @IsString()
  @IsOptional()
  gender?: string;

  @IsString()
  @IsOptional()
  aadhaarNumber?: string;

  @IsString()
  @IsOptional()
  @MaxLength(500)
  @Matches(/^\/uploads\/[0-9a-fA-F-]{36}\.(jpg|png|webp|pdf)$/, {
    message: 'Invalid document URL format.',
  })
  aadhaarFrontUrl?: string;

  @IsString()
  @IsOptional()
  @MaxLength(500)
  @Matches(/^\/uploads\/[0-9a-fA-F-]{36}\.(jpg|png|webp|pdf)$/, {
    message: 'Invalid document URL format.',
  })
  aadhaarBackUrl?: string;
}
