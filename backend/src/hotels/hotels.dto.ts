import { ApiProperty, ApiPropertyOptional, PartialType } from '@nestjs/swagger';
import { Transform, Type } from 'class-transformer';
import {
  ArrayMaxSize,
  IsArray,
  IsInt,
  IsNotEmpty,
  IsOptional,
  IsString,
  Matches,
  Max,
  MaxLength,
  Min,
  ValidateNested,
} from 'class-validator';
import { trim } from '../auth/dto/auth.dto';
import { RefundTierDto } from '../airlines/airlines.dto';

const TIME_RE = /^([01]\d|2[0-3]):[0-5]\d$/;

/** Trims each amenity, drops empty ones and removes duplicates. */
const cleanList = ({ value }: { value: unknown }) =>
  Array.isArray(value)
    ? [...new Set(value.map((v) => (typeof v === 'string' ? v.trim() : v)).filter((v) => v !== ''))]
    : value;

/** HTL-01: admin creates the hotel profile. */
export class CreateHotelDto {
  @ApiProperty({ example: 'Nile Grand Hotel' })
  @Transform(trim) @IsString() @IsNotEmpty() @MaxLength(120)
  name!: string;

  @ApiProperty({ example: '12 Corniche El Nil Street' })
  @Transform(trim) @IsString() @IsNotEmpty() @MaxLength(250)
  address!: string;

  @ApiProperty({ example: 'cairo', description: 'cityId of a seeded city (country is taken from the city)' })
  @Transform(trim) @IsString() @IsNotEmpty()
  cityId!: string;

  @ApiPropertyOptional({ example: 'Riverside hotel in the city centre.' })
  @IsOptional() @IsString() @MaxLength(2000)
  description?: string;

  @ApiPropertyOptional({ example: 4, description: 'Star class 1-5' })
  @IsOptional() @IsInt() @Min(1) @Max(5)
  starRating?: number;

  @ApiPropertyOptional({ type: [String], example: ['WiFi', 'Pool', 'Breakfast'] })
  @IsOptional() @Transform(cleanList) @IsArray() @ArrayMaxSize(30)
  @IsString({ each: true }) @MaxLength(50, { each: true })
  amenities?: string[];
}

/** HTL-01: moderator edits the profile of their own hotel. */
export class UpdateHotelDto extends PartialType(CreateHotelDto) {}

/** HTL-09 + HTL-10: send at least one of the three fields. */
export class HotelPoliciesDto {
  @ApiPropertyOptional({ example: '14:00', description: 'HH:mm, 24h' })
  @IsOptional() @Matches(TIME_RE, { message: 'checkInTime must be HH:mm (24h)' })
  checkInTime?: string;

  @ApiPropertyOptional({ example: '12:00', description: 'HH:mm, 24h' })
  @IsOptional() @Matches(TIME_RE, { message: 'checkOutTime must be HH:mm (24h)' })
  checkOutTime?: string;

  @ApiPropertyOptional({
    type: [RefundTierDto],
    description: 'Replaces ALL tiers. minDaysBefore = days before check-in (unique, >= 0).',
    example: [{ minDaysBefore: 7, refundPercent: 100 }, { minDaysBefore: 2, refundPercent: 50 }],
  })
  @IsOptional() @IsArray() @ArrayMaxSize(20) @ValidateNested({ each: true }) @Type(() => RefundTierDto)
  tiers?: RefundTierDto[];
}