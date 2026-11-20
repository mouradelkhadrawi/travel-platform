import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';
import { Type } from 'class-transformer';
import {
  ArrayMaxSize,
  ArrayMinSize,
  IsArray,
  IsEnum,
  IsInt,
  IsMongoId,
  IsOptional,
  Matches,
  Max,
  Min,
  ValidateNested,
} from 'class-validator';
import { BookingStatus } from '../common/enums';

const DAY_RE = /^\d{4}-\d{2}-\d{2}$/;
const DAY_MSG = 'must be a date in YYYY-MM-DD format';

/** HTL-16: guests assigned to one room. */
export class RoomGuestsDto {
  @ApiProperty({ description: 'Id of the room' })
  @IsMongoId() roomId!: string;

  @ApiProperty({ example: 2, description: 'Adults in this room (>= 0)' })
  @IsInt() @Min(0) @Max(20) adults!: number;

  @ApiPropertyOptional({ type: [Number], example: [5, 9], description: 'Ages of the children in this room (0-17)' })
  @IsOptional() @IsArray() @ArrayMaxSize(20)
  @IsInt({ each: true }) @Min(0, { each: true }) @Max(17, { each: true })
  childAges?: number[];
}

/** HTL-16 + HTL-18: several rooms of ONE hotel for the SAME dates = one reservation. */
export class CreateHotelBookingDto {
  @ApiProperty({ description: 'Id of the hotel' })
  @IsMongoId() hotelId!: string;

  @ApiProperty({ example: '2026-12-15' }) @Matches(DAY_RE, { message: `checkIn ${DAY_MSG}` }) checkIn!: string;
  @ApiProperty({ example: '2026-12-18' }) @Matches(DAY_RE, { message: `checkOut ${DAY_MSG}` }) checkOut!: string;

  @ApiProperty({ type: [RoomGuestsDto] })
  @IsArray() @ArrayMinSize(1) @ArrayMaxSize(10)
  @ValidateNested({ each: true }) @Type(() => RoomGuestsDto)
  rooms!: RoomGuestsDto[];
}

export enum BookingGroup {
  UPCOMING = 'UPCOMING',
  PAST = 'PAST',
  CANCELLED = 'CANCELLED',
}

export enum HotelBookingSort {
  CREATED = 'createdAt',
  CHECK_IN = 'checkIn',
  TOTAL = 'totalPrice',
}

class PageQueryDto {
  @ApiPropertyOptional({ example: 1, default: 1 })
  @IsOptional() @Type(() => Number) @IsInt() @Min(1)
  page?: number;

  @ApiPropertyOptional({ example: 10, default: 10 })
  @IsOptional() @Type(() => Number) @IsInt() @Min(1) @Max(50)
  limit?: number;
}

/** HTL-20 */
export class MyHotelBookingsQueryDto extends PageQueryDto {
  @ApiPropertyOptional({ enum: BookingGroup, description: 'Leave empty for all reservations' })
  @IsOptional() @IsEnum(BookingGroup) group?: BookingGroup;

  @ApiPropertyOptional({ enum: HotelBookingSort, default: HotelBookingSort.CREATED })
  @IsOptional() @IsEnum(HotelBookingSort) sortBy?: HotelBookingSort;

  @ApiPropertyOptional({ enum: ['asc', 'desc'], default: 'desc' })
  @IsOptional() @IsEnum(['asc', 'desc']) order?: 'asc' | 'desc';
}

/** HTL-22: moderator's list for one hotel. */
export class ReservationsQueryDto extends PageQueryDto {
  @ApiPropertyOptional({ enum: BookingStatus })
  @IsOptional() @IsEnum(BookingStatus) status?: BookingStatus;

  @ApiPropertyOptional({ example: '2026-12-01', description: 'Check-in on or after this day' })
  @IsOptional() @Matches(DAY_RE, { message: `from ${DAY_MSG}` }) from?: string;

  @ApiPropertyOptional({ example: '2026-12-31', description: 'Check-in on or before this day' })
  @IsOptional() @Matches(DAY_RE, { message: `to ${DAY_MSG}` }) to?: string;
}