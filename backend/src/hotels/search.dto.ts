import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';
import { Transform, Type } from 'class-transformer';
import { IsEnum, IsInt, IsNumber, IsOptional, IsString, Length, Matches, Max, Min } from 'class-validator';
import { trim } from '../auth/dto/auth.dto';

const DAY_RE = /^\d{4}-\d{2}-\d{2}$/;
const DAY_MSG = 'must be a date in YYYY-MM-DD format';

/** HTL-15: both dates required. */
export class StayQueryDto {
  @ApiProperty({ example: '2026-12-15' }) @Matches(DAY_RE, { message: `checkIn ${DAY_MSG}` }) checkIn!: string;
  @ApiProperty({ example: '2026-12-18' }) @Matches(DAY_RE, { message: `checkOut ${DAY_MSG}` }) checkOut!: string;
}

/** HTL-02: dates are optional on the hotel details page. */
export class OptionalStayQueryDto {
  @ApiPropertyOptional({ example: '2026-12-15' })
  @IsOptional() @Matches(DAY_RE, { message: `checkIn ${DAY_MSG}` }) checkIn?: string;

  @ApiPropertyOptional({ example: '2026-12-18' })
  @IsOptional() @Matches(DAY_RE, { message: `checkOut ${DAY_MSG}` }) checkOut?: string;
}

export enum HotelSortBy {
  PRICE = 'price',
  RATING = 'rating',
}

/** HTL-11 + HTL-12 */
export class HotelSearchDto extends StayQueryDto {
  @ApiPropertyOptional({ example: 'cairo', description: 'cityId of a seeded city' })
  @IsOptional() @Transform(trim) @IsString() cityId?: string;

  @ApiPropertyOptional({ example: 'EG', description: 'Country code (use cityId or countryCode, or both)' })
  @IsOptional()
  @Transform(({ value }) => (typeof value === 'string' ? value.trim().toUpperCase() : value))
  @IsString() @Length(2, 3)
  countryCode?: string;

  @ApiProperty({ example: 2, description: 'Number of guests (>= 1)' })
  @Type(() => Number) @IsInt() @Min(1) @Max(100)
  guests!: number;

  @ApiPropertyOptional({ example: 1, default: 1, description: 'Number of rooms' })
  @IsOptional() @Type(() => Number) @IsInt() @Min(1) @Max(10)
  rooms?: number;

  @ApiPropertyOptional({ example: 50, description: 'Min price per night (inclusive)' })
  @IsOptional() @Type(() => Number) @IsNumber() @Min(0)
  minPrice?: number;

  @ApiPropertyOptional({ example: 300, description: 'Max price per night (inclusive)' })
  @IsOptional() @Type(() => Number) @IsNumber() @Min(0)
  maxPrice?: number;

  @ApiPropertyOptional({ example: 4, description: 'Minimum average rating 1-5 (unrated hotels are excluded)' })
  @IsOptional() @Type(() => Number) @IsNumber() @Min(1) @Max(5)
  minRating?: number;

  @ApiPropertyOptional({ enum: HotelSortBy, default: HotelSortBy.PRICE })
  @IsOptional() @IsEnum(HotelSortBy) sortBy?: HotelSortBy;

  @ApiPropertyOptional({ enum: ['asc', 'desc'], description: 'Default: asc for price, desc for rating' })
  @IsOptional() @IsEnum(['asc', 'desc']) order?: 'asc' | 'desc';

  @ApiPropertyOptional({ example: 1, default: 1 })
  @IsOptional() @Type(() => Number) @IsInt() @Min(1)
  page?: number;

  @ApiPropertyOptional({ example: 10, default: 10 })
  @IsOptional() @Type(() => Number) @IsInt() @Min(1) @Max(50)
  limit?: number;
}