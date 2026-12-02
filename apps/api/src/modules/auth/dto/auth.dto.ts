import {
  IsEmail,
  IsString,
  MinLength,
  MaxLength,
  Matches,
  IsOptional,
  IsBoolean,
} from 'class-validator';
import { ApiProperty } from '@nestjs/swagger';

export class RegisterDto {
  @ApiProperty({ example: 'listener@sonora.app' })
  @IsEmail({}, { message: 'Please enter a valid email address' })
  email: string;

  @ApiProperty({ example: 'SonoraPass123!' })
  @IsString()
  @MinLength(8, { message: 'Password must be at least 8 characters long' })
  @MaxLength(72)
  @Matches(/^(?=.*[A-Za-z])(?=.*\d).+$/, {
    message: 'Password must include at least one letter and one number',
  })
  password: string;

  @IsOptional()
  @IsString()
  confirmPassword?: string;

  @ApiProperty({ example: 'alex_sound' })
  @IsString()
  @MinLength(3, { message: 'Username must be at least 3 characters' })
  @MaxLength(30, { message: 'Username cannot exceed 30 characters' })
  @Matches(/^[a-zA-Z0-9_.-]+$/, {
    message: 'Username may only contain letters, numbers, underscores, dots, and hyphens',
  })
  username: string;

  @ApiProperty({ example: 'Alex Rivera' })
  @IsString()
  @MinLength(1, { message: 'Display name is required' })
  @MaxLength(60)
  displayName: string;
}

export class LoginDto {
  @ApiProperty({ example: 'listener@sonora.app or alex_sound', required: false })
  @IsOptional()
  @IsString()
  identifier?: string;

  @ApiProperty({ example: 'listener@sonora.app', required: false })
  @IsOptional()
  @IsString()
  email?: string;

  @ApiProperty({ example: 'SonoraPass123!' })
  @IsString()
  @MinLength(1, { message: 'Password is required' })
  password: string;

  @IsOptional()
  @IsBoolean()
  rememberMe?: boolean;
}

export class RefreshTokenDto {
  @IsOptional()
  @IsString()
  refreshToken?: string;
}

export class ForgotPasswordDto {
  @IsEmail({}, { message: 'Please enter a valid email address' })
  email: string;
}

export class ResetPasswordDto {
  @IsString()
  @MinLength(16)
  token: string;

  @IsString()
  @MinLength(8)
  @MaxLength(72)
  newPassword: string;
}

export class ChangePasswordDto {
  @IsString()
  @MinLength(1)
  currentPassword: string;

  @IsString()
  @MinLength(8)
  @MaxLength(72)
  newPassword: string;
}

export class VerifyEmailDto {
  @IsString()
  @MinLength(16)
  token: string;
}
