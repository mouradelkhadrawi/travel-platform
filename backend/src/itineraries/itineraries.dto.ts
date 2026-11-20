import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';
import { Transform, Type } from 'class-transformer';
import {
  ArrayMaxSize,
  ArrayMinSize,
  IsArray,
  IsEnum,
  IsIn,
  IsInt,
  IsMongoId,
  IsNotEmpty,
  IsNumber,
  IsOptional,
  IsString,
  Matches,
  Max,
  MaxLength,
  Min,
  ValidateIf,
} from 'class-validator';
import { BudgetCategory, Visibility } from '../common/enums';
import { trim } from '../auth/dto/auth.dto';
import { PaginationQueryDto } from '../common/dto/pagination.dto';

const DAY_RE = /^\d{4}-\d{2}-\d{2}$/;
const TIME_RE = /^([01]\d|2[0-3]):[0-5]\d$/;
const CURRENCY_RE = /^[A-Za-z]{3}$/;
const upper = ({ value }: { value: unknown }) => (typeof value === 'string' ? value.trim().toUpperCase() : value);
const upperList = ({ value }: { value: unknown }) =>
  Array.isArray(value) ? value.map((v) => (typeof v === 'string' ? v.trim().toUpperCase() : v)) : value;

export const MAX_DAYS = 60;
export const TRANSPORT_MODES = ['FLIGHT', 'TRAIN', 'BUS', 'CAR', 'FERRY', 'OTHER'] as const;

// ---------------- itinerary (ITN-01 / ITN-20) ----------------

export class CreateItineraryDto {
  @ApiProperty({ example: 'Egypt & Dubai winter trip', maxLength: 100 })
  @Transform(trim) @IsString() @IsNotEmpty() @MaxLength(100)
  title: string;

  @ApiProperty({ example: ['EG', 'AE'], description: 'one or more country codes from GET /api/countries' })
  @Transform(upperList) @IsArray() @ArrayMinSize(1) @ArrayMaxSize(50) @IsString({ each: true })
  countries: string[];

  @ApiProperty({ example: '2026-12-20', description: 'YYYY-MM-DD; day 1 is on this date' })
  @Matches(DAY_RE, { message: 'startDate must be a date in YYYY-MM-DD format' })
  startDate: string;
}

export class UpdateItineraryDto {
  @ApiPropertyOptional({ example: 'Egypt & Dubai winter trip (v2)', maxLength: 100 })
  @IsOptional() @Transform(trim) @IsString() @IsNotEmpty() @MaxLength(100)
  title?: string;

  @ApiPropertyOptional({ example: ['EG'] })
  @IsOptional() @Transform(upperList) @IsArray() @ArrayMinSize(1) @ArrayMaxSize(50) @IsString({ each: true })
  countries?: string[];

  @ApiPropertyOptional({ example: '2026-12-21' })
  @IsOptional() @Matches(DAY_RE, { message: 'startDate must be a date in YYYY-MM-DD format' })
  startDate?: string;

  @ApiPropertyOptional({ enum: Visibility, description: 'ITN-20: PUBLIC appears in shared search, PRIVATE removes it immediately' })
  @IsOptional() @IsEnum(Visibility)
  visibility?: Visibility;
}

export class MyItinerariesQueryDto extends PaginationQueryDto {
  @ApiPropertyOptional({ enum: ['updatedAt', 'createdAt', 'startDate', 'title'], default: 'updatedAt' })
  @IsOptional() @IsIn(['updatedAt', 'createdAt', 'startDate', 'title'])
  declare sortBy?: string;
}

// ---------------- days (ITN-05 / 07 / 08) ----------------

export class AddDayDto {
  @ApiProperty({ example: 'cairo', description: 'cityId from GET /api/cities' })
  @Transform(trim) @IsString() @IsNotEmpty()
  cityId: string;

  @ApiPropertyOptional({ example: 'Pyramids in the morning' })
  @IsOptional() @IsString() @MaxLength(2000)
  notes?: string;

  @ApiPropertyOptional({ example: 1, description: 'insert at this day number (default: at the end)' })
  @IsOptional() @Type(() => Number) @IsInt() @Min(1) @Max(MAX_DAYS)
  position?: number;
}

export class UpdateDayDto {
  @ApiPropertyOptional({ example: 'dubai' })
  @IsOptional() @Transform(trim) @IsString() @IsNotEmpty()
  cityId?: string;

  @ApiPropertyOptional({ example: 'Desert safari' })
  @IsOptional() @IsString() @MaxLength(2000)
  notes?: string;
}

/** ITN-08: either send the full new order (dayIds) OR move one day (dayId + position). */
export class ReorderDaysDto {
  @ApiPropertyOptional({ type: [String], description: 'ALL day ids in the new order' })
  @IsOptional() @IsArray() @ArrayMaxSize(MAX_DAYS) @IsMongoId({ each: true })
  dayIds?: string[];

  @ApiPropertyOptional({ description: 'the day to move (use with position)' })
  @IsOptional() @IsMongoId()
  dayId?: string;

  @ApiPropertyOptional({ example: 1, description: 'new day number for dayId' })
  @IsOptional() @Type(() => Number) @IsInt() @Min(1) @Max(MAX_DAYS)
  position?: number;
}

// ---------------- activities (ITN-10) ----------------

export class CreateActivityDto {
  @ApiProperty({ example: 'Giza Pyramids tour', maxLength: 100 })
  @Transform(trim) @IsString() @IsNotEmpty() @MaxLength(100)
  name: string;

  @ApiPropertyOptional({ example: 'Guided tour, bring water' })
  @IsOptional() @IsString() @MaxLength(2000)
  description?: string;

  @ApiPropertyOptional({ example: '09:30', description: 'HH:mm (24h)' })
  @IsOptional() @Matches(TIME_RE, { message: 'time must be HH:mm' })
  time?: string;

  @ApiPropertyOptional({ example: 25, description: '>= 0; counted under ACTIVITIES in the budget' })
  @IsOptional() @Type(() => Number) @IsNumber() @Min(0)
  cost?: number;

  @ApiPropertyOptional({ example: 'USD', description: 'required when cost is given' })
  @ValidateIf((o) => o.cost !== undefined && o.cost !== null)
  @Transform(upper) @Matches(CURRENCY_RE, { message: 'costCurrency must be a 3-letter currency code' })
  costCurrency?: string;
}

export class UpdateActivityDto {
  @ApiPropertyOptional({ example: 'Giza Pyramids + Sphinx' })
  @IsOptional() @Transform(trim) @IsString() @IsNotEmpty() @MaxLength(100)
  name?: string;

  @ApiPropertyOptional() @IsOptional() @IsString() @MaxLength(2000)
  description?: string;

  @ApiPropertyOptional({ example: '10:00' })
  @IsOptional() @Matches(TIME_RE, { message: 'time must be HH:mm' })
  time?: string;

  @ApiPropertyOptional({ example: 30 })
  @IsOptional() @Type(() => Number) @IsNumber() @Min(0)
  cost?: number;

  @ApiPropertyOptional({ example: 'EGP' })
  @IsOptional() @Transform(upper) @Matches(CURRENCY_RE, { message: 'costCurrency must be a 3-letter currency code' })
  costCurrency?: string;
}

// ---------------- budgets (ITN-14) ----------------

export class CreateBudgetDto {
  @ApiProperty({ enum: BudgetCategory, example: BudgetCategory.FOOD })
  @IsEnum(BudgetCategory)
  category: BudgetCategory;

  @ApiProperty({ example: 40, description: '>= 0' })
  @Type(() => Number) @IsNumber() @Min(0)
  amount: number;

  @ApiProperty({ example: 'USD', description: 'supported currency (GET /api/currencies)' })
  @Transform(upper) @Matches(CURRENCY_RE, { message: 'currency must be a 3-letter currency code' })
  currency: string;

  @ApiPropertyOptional({ example: 'Lunch + dinner' })
  @IsOptional() @IsString() @MaxLength(300)
  description?: string;
}

export class UpdateBudgetDto {
  @ApiPropertyOptional({ enum: BudgetCategory }) @IsOptional() @IsEnum(BudgetCategory)
  category?: BudgetCategory;

  @ApiPropertyOptional({ example: 55 }) @IsOptional() @Type(() => Number) @IsNumber() @Min(0)
  amount?: number;

  @ApiPropertyOptional({ example: 'EGP' })
  @IsOptional() @Transform(upper) @Matches(CURRENCY_RE, { message: 'currency must be a 3-letter currency code' })
  currency?: string;

  @ApiPropertyOptional() @IsOptional() @IsString() @MaxLength(300)
  description?: string;
}

// ---------------- transport costs (ITN-16) ----------------

export class CreateTransportDto {
  @ApiProperty({ enum: TRANSPORT_MODES, example: 'FLIGHT' })
  @Transform(upper) @IsIn(TRANSPORT_MODES)
  mode: string;

  @ApiProperty({ example: 'cairo' }) @Transform(trim) @IsString() @IsNotEmpty()
  fromCityId: string;

  @ApiProperty({ example: 'dubai' }) @Transform(trim) @IsString() @IsNotEmpty()
  toCityId: string;

  @ApiProperty({ example: 180 }) @Type(() => Number) @IsNumber() @Min(0)
  amount: number;

  @ApiProperty({ example: 'USD' })
  @Transform(upper) @Matches(CURRENCY_RE, { message: 'currency must be a 3-letter currency code' })
  currency: string;

  @ApiProperty({ description: 'id of the itinerary day the trip happens on' }) @IsMongoId()
  dayId: string;
}

export class UpdateTransportDto {
  @ApiPropertyOptional({ enum: TRANSPORT_MODES }) @IsOptional() @Transform(upper) @IsIn(TRANSPORT_MODES)
  mode?: string;

  @ApiPropertyOptional({ example: 'cairo' }) @IsOptional() @Transform(trim) @IsString() @IsNotEmpty()
  fromCityId?: string;

  @ApiPropertyOptional({ example: 'dubai' }) @IsOptional() @Transform(trim) @IsString() @IsNotEmpty()
  toCityId?: string;

  @ApiPropertyOptional({ example: 150 }) @IsOptional() @Type(() => Number) @IsNumber() @Min(0)
  amount?: number;

  @ApiPropertyOptional({ example: 'USD' })
  @IsOptional() @Transform(upper) @Matches(CURRENCY_RE, { message: 'currency must be a 3-letter currency code' })
  currency?: string;

  @ApiPropertyOptional() @IsOptional() @IsMongoId()
  dayId?: string;
}

// ---------------- public search (ITN-21) ----------------

export class PublicSearchQueryDto extends PaginationQueryDto {
  @ApiPropertyOptional({ example: 'egypt', description: 'keyword in title, country (code or name) or city' })
  @IsOptional() @Transform(trim) @IsString() @MaxLength(100)
  q?: string;

  @ApiPropertyOptional({ example: 'EG' }) @IsOptional() @Transform(upper) @IsString()
  country?: string;

  @ApiPropertyOptional({ example: 'cairo', description: 'cityId' }) @IsOptional() @Transform(trim) @IsString()
  cityId?: string;

  @ApiPropertyOptional({ example: 1 }) @IsOptional() @Type(() => Number) @IsInt() @Min(0) @Max(MAX_DAYS)
  minDays?: number;

  @ApiPropertyOptional({ example: 10 }) @IsOptional() @Type(() => Number) @IsInt() @Min(0) @Max(MAX_DAYS)
  maxDays?: number;

  @ApiPropertyOptional({ enum: ['updatedAt', 'createdAt', 'startDate', 'title', 'cloneCount'], default: 'updatedAt' })
  @IsOptional() @IsIn(['updatedAt', 'createdAt', 'startDate', 'title', 'cloneCount'])
  declare sortBy?: string;
}

// ---------------- hotels / flights from the itinerary (ITN-25 / 26) ----------------

export class ItineraryHotelsQueryDto {
  @ApiPropertyOptional({ description: 'groupIndex from GET /itineraries/:id cityGroups (1 = first group)', example: 1, default: 1 })
  @IsOptional() @Type(() => Number) @IsInt() @Min(1)
  group?: number;

  @ApiProperty({ example: 2 }) @Type(() => Number) @IsInt() @Min(1) @Max(100)
  guests: number;

  @ApiPropertyOptional({ example: 1, default: 1 }) @IsOptional() @Type(() => Number) @IsInt() @Min(1) @Max(10)
  rooms?: number;

  @ApiPropertyOptional({ enum: ['price', 'rating'] }) @IsOptional() @IsIn(['price', 'rating'])
  sortBy?: 'price' | 'rating';

  @ApiPropertyOptional({ enum: ['asc', 'desc'] }) @IsOptional() @IsIn(['asc', 'desc'])
  order?: 'asc' | 'desc';

  @ApiPropertyOptional({ default: 1 }) @IsOptional() @Type(() => Number) @IsInt() @Min(1)
  page?: number;

  @ApiPropertyOptional({ default: 10 }) @IsOptional() @Type(() => Number) @IsInt() @Min(1) @Max(50)
  limit?: number;
}

export class ItineraryFlightsQueryDto {
  @ApiProperty({ example: 'LHR', description: 'origin airport IATA code' })
  @Transform(upper) @Matches(/^[A-Z]{3}$/, { message: 'from must be a 3-letter IATA code' })
  from: string;

  @ApiPropertyOptional({ enum: ['ONE_WAY', 'ROUND_TRIP'], default: 'ROUND_TRIP' })
  @IsOptional() @IsIn(['ONE_WAY', 'ROUND_TRIP'])
  tripType?: 'ONE_WAY' | 'ROUND_TRIP';

  @ApiPropertyOptional({ description: 'defaults to the itinerary start date' })
  @IsOptional() @Matches(DAY_RE, { message: 'departDate must be YYYY-MM-DD' })
  departDate?: string;

  @ApiPropertyOptional({ description: "defaults to the last day's date (round trip only)" })
  @IsOptional() @Matches(DAY_RE, { message: 'returnDate must be YYYY-MM-DD' })
  returnDate?: string;

  @ApiPropertyOptional({ default: 1 }) @IsOptional() @Type(() => Number) @IsInt() @Min(1) @Max(9) adults?: number;
  @ApiPropertyOptional({ default: 0 }) @IsOptional() @Type(() => Number) @IsInt() @Min(0) @Max(9) children?: number;
  @ApiPropertyOptional({ default: 0 }) @IsOptional() @Type(() => Number) @IsInt() @Min(0) @Max(9) infants?: number;

  @ApiPropertyOptional({ enum: ['ECONOMY', 'PREMIUM_ECONOMY', 'BUSINESS', 'FIRST'] })
  @IsOptional() @IsIn(['ECONOMY', 'PREMIUM_ECONOMY', 'BUSINESS', 'FIRST'])
  cabinClass?: string;

  @ApiPropertyOptional({ enum: ['price', 'durationMinutes', 'departureTime'] })
  @IsOptional() @IsIn(['price', 'durationMinutes', 'departureTime'])
  sortBy?: string;

  @ApiPropertyOptional({ enum: ['asc', 'desc'] }) @IsOptional() @IsIn(['asc', 'desc'])
  order?: 'asc' | 'desc';
}
