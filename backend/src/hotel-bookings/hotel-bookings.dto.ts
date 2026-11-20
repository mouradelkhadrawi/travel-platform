import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';
import { Type } from 'class-transformer';
import {
  ArrayMaxSize,
  ArrayMinSize,
  IsArray,
  IsInt,
  IsMongoId,
  IsOptional,
  Matches,
  Max,
  Min,
  ValidateNested,
} from 'class-validator';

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