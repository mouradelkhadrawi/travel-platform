import { ApiProperty } from '@nestjs/swagger';
import { Equals, IsBoolean, IsEmail, IsNotEmpty, IsString, Matches, MaxLength } from 'class-validator';
import { Transform } from 'class-transformer';
import { PASSWORD_MESSAGE, PASSWORD_REGEX } from '../password.util';

export const trimLower = ({ value }: { value: unknown }) => (typeof value === 'string' ? value.trim().toLowerCase() : value);
export const trim = ({ value }: { value: unknown }) => (typeof value === 'string' ? value.trim() : value);

/** ACC-01 */
export class RegisterDto {
  @ApiProperty({ example: 'Sara Ahmed' })
  @Transform(trim)
  @IsString()
  @IsNotEmpty()
  @MaxLength(100)
  name: string;

  @ApiProperty({ example: 'sara@example.com' })
  @Transform(trimLower)
  @IsEmail({}, { message: 'Email is invalid' })
  email: string;

  @ApiProperty({ example: 'travel2026' })
  @Matches(PASSWORD_REGEX, { message: PASSWORD_MESSAGE })
  password: string;

  @ApiProperty({ example: true, description: 'Terms-and-privacy consent checkbox - must be true' })
  @IsBoolean()
  @Equals(true, { message: 'You must accept the terms and privacy policy' })
  acceptTerms: boolean;
}

/** ACC-04 */
export class LoginDto {
  @ApiProperty({ example: 'sara@example.com' })
  @Transform(trimLower)
  @IsEmail()
  email: string;

  @ApiProperty({ example: 'travel2026' })
  @IsString()
  @IsNotEmpty()
  password: string;
}

/** ACC-08 */
export class ChangePasswordDto {
  @ApiProperty()
  @IsString()
  @IsNotEmpty()
  currentPassword: string;

  @ApiProperty()
  @Matches(PASSWORD_REGEX, { message: PASSWORD_MESSAGE })
  newPassword: string;
}
