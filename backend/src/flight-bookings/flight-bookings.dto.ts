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
  ValidateNested,
} from 'class-validator';
import { CabinClass, PassengerType } from '../common/enums';
import { trim } from '../auth/dto/auth.dto';
import { PaginationQueryDto } from '../common/dto/pagination.dto';

/** FLT-19 */
export class PassengerDto {
  @ApiProperty({ enum: PassengerType, description: 'validated against date of birth (FLT-12b)' })
  @IsEnum(PassengerType)
  type: PassengerType;

  @ApiProperty({ example: 'Sara Ahmed' }) @Transform(trim) @IsString() @IsNotEmpty() @MaxLength(100) fullName: string;

  @ApiProperty({ example: '1998-04-12' })
  @Matches(/^\d{4}-\d{2}-\d{2}$/, { message: 'dateOfBirth must be YYYY-MM-DD' })
  dateOfBirth: string;

  @ApiProperty({ example: 'A12345678', description: 'passport / ID number' })
  @Transform(trim)
  @IsString()
  @IsNotEmpty()
  @MaxLength(30)
  documentNumber: string;

  @ApiPropertyOptional({ example: 1, default: 0 }) @IsOptional() @IsInt() @Min(0) @Max(20) extraBags?: number;
  @ApiPropertyOptional({ example: 20, description: 'total kg of extra bags (default: bags x cabin max)' })
  @IsOptional()
  @IsNumber()
  @Min(0)
  extraBaggageKg?: number;
}

/** Same body for the summary (POST /flight-bookings) and the hold (POST /flight-bookings/hold). */
export class FlightBookingRequestDto {
  @ApiProperty() @IsMongoId() outboundFlightId: string;
  @ApiProperty({ enum: CabinClass }) @IsEnum(CabinClass) outboundCabinClass: CabinClass;

  @ApiPropertyOptional({ description: 'round trip (FLT-12a)' }) @IsOptional() @IsMongoId() returnFlightId?: string;
  @ApiPropertyOptional({ enum: CabinClass }) @IsOptional() @IsEnum(CabinClass) returnCabinClass?: CabinClass;

  @ApiProperty({ type: [PassengerDto] })
  @IsArray()
  @ArrayMinSize(1)
  @ArrayMaxSize(9)
  @ValidateNested({ each: true })
  @Type(() => PassengerDto)
  passengers: PassengerDto[];
}

/** FLT-25 */
export class MyFlightBookingsQueryDto extends PaginationQueryDto {
  @ApiPropertyOptional({ enum: ['UPCOMING', 'PAST', 'CANCELLED'] })
  @IsOptional()
  @IsIn(['UPCOMING', 'PAST', 'CANCELLED'])
  group?: 'UPCOMING' | 'PAST' | 'CANCELLED';
}
