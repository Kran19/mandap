import { IsNotEmpty, IsString, MaxLength, MinLength } from 'class-validator';

export class ForgotPasswordSendOtpDto {
  @IsString()
  @IsNotEmpty({ message: 'Phone number is required.' })
  phone!: string;
}

export class ForgotPasswordResetDto {
  @IsString()
  @IsNotEmpty({ message: 'Challenge ID is required.' })
  challengeId!: string;

  @IsString()
  @IsNotEmpty({ message: 'OTP is required.' })
  otp!: string;

  @IsString()
  @MinLength(8, { message: 'Password must be at least 8 characters long.' })
  @MaxLength(64, { message: 'Password must not exceed 64 characters.' })
  newPassword!: string;
}

export class CheckPhoneDto {
  @IsString()
  @IsNotEmpty({ message: 'Phone number is required.' })
  phone!: string;
}
