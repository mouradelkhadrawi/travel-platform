import { ApiProperty, ApiPropertyOptional, OmitType, PartialType } from '@nestjs/swagger';
import { Transform } from 'class-transformer';
import { IsEnum, IsInt, IsMongoId, IsNotEmpty, IsNumber, IsOptional, IsString, Matches, Max, MaxLength, Min } from 'class-validator';
import { trim } from '../auth/dto/auth.dto';

const DAY_RE = /^\d{4}-\d{2}-\d{2}$/;
const DAY_MSG = 'must be a date in YYYY-MM-DD format';

/** HTL-03 */
export class CreateRoomDto {
  @ApiProperty({ example: '101', description: 'Unique inside the hotel' })
  @Transform(trim) @IsString() @IsNotEmpty() @MaxLength(30)
  roomNumber!: string;

  @ApiProperty({ example: 'Double' })
  @Transform(trim) @IsString() @IsNotEmpty() @MaxLength(50)
  roomType!: string;

  @ApiProperty({ example: 2 }) @IsInt() @Min(1) @Max(20) beds!: number;
  @ApiProperty({ example: 3 }) @IsInt() @Min(1) @Max(20) maxOccupancy!: number;

  @ApiProperty({ example: 120, description: 'Price per night (> 0), platform currency' })
  @IsNumber({ maxDecimalPlaces: 2 }) @Min(0.01)
  pricePerNight!: number;
}

/** HTL-05: the room number cannot change. Availability is edited through the availability endpoints. */
export class UpdateRoomDto extends PartialType(OmitType(CreateRoomDto, ['roomNumber'] as const)) {}

/** HTL-04 */
export class AddRangeDto {
  @ApiProperty({ example: '2026-12-01', description: 'First bookable night' })
  @Matches(DAY_RE, { message: `from ${DAY_MSG}` }) from!: string;

  @ApiProperty({ example: '2026-12-31', description: 'Last bookable night (inclusive)' })
  @Matches(DAY_RE, { message: `to ${DAY_MSG}` }) to!: string;
}

export enum AvailabilityAction {
  UPDATE_RANGE = 'UPDATE_RANGE',
  REMOVE_RANGE = 'REMOVE_RANGE',
  BLOCK = 'BLOCK',
  UNBLOCK = 'UNBLOCK',
  DEACTIVATE = 'DEACTIVATE',
  ACTIVATE = 'ACTIVATE',
}

/**
 * HTL-05 / HTL-06. Which fields are needed depends on the action:
 * UPDATE_RANGE: rangeId, from, to | REMOVE_RANGE: rangeId | BLOCK / UNBLOCK: from, to | DEACTIVATE / ACTIVATE: nothing
 */
export class ChangeAvailabilityDto {
  @ApiProperty({ enum: AvailabilityAction, example: 'BLOCK' })
  @IsEnum(AvailabilityAction) action!: AvailabilityAction;

  @ApiPropertyOptional({ description: 'Id of an availability range (UPDATE_RANGE / REMOVE_RANGE)' })
  @IsOptional() @IsMongoId() rangeId?: string;

  @ApiPropertyOptional({ example: '2026-12-10' })
  @IsOptional() @Matches(DAY_RE, { message: `from ${DAY_MSG}` }) from?: string;

  @ApiPropertyOptional({ example: '2026-12-12' })
  @IsOptional() @Matches(DAY_RE, { message: `to ${DAY_MSG}` }) to?: string;
}

/** HTL-08 */
export class CalendarQueryDto {
  @ApiProperty({ example: '2026-12-01' }) @Matches(DAY_RE, { message: `from ${DAY_MSG}` }) from!: string;
  @ApiProperty({ example: '2026-12-14', description: 'Inclusive, at most 62 nights' })
  @Matches(DAY_RE, { message: `to ${DAY_MSG}` }) to!: string;
}