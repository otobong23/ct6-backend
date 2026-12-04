import { IsNotEmpty, IsOptional, IsString, Matches, MinLength } from 'class-validator';

export class WalletPasswordDto {
  @IsOptional()
  @IsString()
  currentPassword?: string;

  @IsNotEmpty()
  @IsString()
  @MinLength(8)
  newPassword!: string;
}

export class VerifyWalletPasswordResetCodeDto {
  @IsString()
  @Matches(/^\d{6}$/)
  code!: string;
}

export class ResetWalletPasswordDto {
  @IsString()
  @IsNotEmpty()
  token!: string;

  @IsString()
  @MinLength(8)
  newPassword!: string;
}
