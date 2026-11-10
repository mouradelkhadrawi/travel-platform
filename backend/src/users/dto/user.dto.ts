import { ApiPropertyOptional } from '@nestjs/swagger';
import { Transform } from 'class-transformer';
import { IsNotEmpty, IsOptional, IsString, Matches, MaxLength } from 'class-validator';
import { trim } from '../../auth/dto/auth.dto';

/** ACC-09: name, phone, preferred currency. Email, role and status can't be changed here. */
export class UpdateProfileDto {
  @ApiPropertyOptional({ example: 'Sara Ahmed' })
  @IsOptional()
  @Transform(trim)
  @IsString()
  @IsNotEmpty()
  @MaxLength(100)
  name?: string;

  @ApiPropertyOptional({ example: '+201001234567' })
  @IsOptional()
  @Matches(/^\+?[0-9 ()-]{6,20}$/, { message: 'Phone number is invalid' })
  phone?: string;

  @ApiPropertyOptional({ example: 'EGP', description: 'A supported currency (GET /api/currencies)' })
  @IsOptional()
  @Matches(/^[A-Z]{3}$/, { message: 'preferredCurrency must be a 3-letter code' })
  preferredCurrency?: string;
}
