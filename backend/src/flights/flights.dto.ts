import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';
import { Type } from 'class-transformer';
import { ArrayMaxSize, ArrayMinSize, IsArray, IsEnum, IsIn, IsInt, IsNumber, IsOptional, Matches, Max, Min, ValidateNested } from 'class-validator';
import { CabinClass } from '../common/enums';
import { PaginationQueryDto } from '../common/dto/pagination.dto';

const IATA = /^[A-Z]{3}$/i;
/** "2026-12-20T14:30" - LOCAL time at the airport, no offset. */
const LOCAL_DT = /^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}$/;
const DATE = /^\d{4}-\d{2}-\d{2}$/;

/** FLT-04 */
export class CabinDto {
  @ApiProperty({ enum: CabinClass }) @IsEnum(CabinClass) cabinClass: CabinClass;
  @ApiProperty({ example: 150, description: 'whole number > 0' }) @IsInt() @Min(1) @Max(1000) totalSeats: number;
  @ApiProperty({ example: 250, description: 'fare per seat (> 0), platform currency' }) @IsNumber() @Min(0.01) price: number;
  @ApiProperty({ example: 1, description: 'free baggage allowance (bags)' }) @IsInt() @Min(0) @Max(10) freeBags: number;
  @ApiProperty({ example: 23, description: 'max kg per bag' }) @IsNumber() @Min(1) @Max(50) maxKgPerBag: number;
}

/** FLT-03 */
export class CreateFlightDto {
  @ApiProperty({ example: 'NP101' }) @Matches(/^[A-Z0-9]{2,3}\d{1,4}$/i, { message: 'flightNumber must look like NP101' }) flightNumber: string;
  @ApiProperty({ example: 'CAI' }) @Matches(IATA) originAirport: string;
  @ApiProperty({ example: 'DXB' }) @Matches(IATA) destinationAirport: string;
  @ApiProperty({ example: '2026-12-20T14:30', description: 'LOCAL time at the departure airport' })
  @Matches(LOCAL_DT, { message: 'departureLocal must be YYYY-MM-DDTHH:mm' })
  departureLocal: string;
  @ApiProperty({ example: '2026-12-20T19:45', description: 'LOCAL time at the arrival airport' })
  @Matches(LOCAL_DT, { message: 'arrivalLocal must be YYYY-MM-DDTHH:mm' })
  arrivalLocal: string;
  @ApiProperty({ type: [CabinDto] })
  @IsArray()
  @ArrayMinSize(1)
  @ArrayMaxSize(4)
  @ValidateNested({ each: true })
  @Type(() => CabinDto)
  cabins: CabinDto[];
}

/** FLT-11 / FLT-12 / FLT-15 */
export class FlightSearchDto extends PaginationQueryDto {
  @ApiProperty({ example: 'CAI' }) @Matches(IATA) from: string;
  @ApiProperty({ example: 'DXB' }) @Matches(IATA) to: string;
  @ApiProperty({ example: '2026-12-20', description: 'local date at the departure airport' })
  @Matches(DATE, { message: 'departDate must be YYYY-MM-DD' })
  departDate: string;
  @ApiPropertyOptional({ example: '2026-12-27', description: 'set for a round trip (FLT-12a)' })
  @IsOptional()
  @Matches(DATE, { message: 'returnDate must be YYYY-MM-DD' })
  returnDate?: string;
  @ApiPropertyOptional({ default: 1 }) @IsOptional() @Type(() => Number) @IsInt() @Min(1) @Max(9) adults: number = 1;
  @ApiPropertyOptional({ default: 0 }) @IsOptional() @Type(() => Number) @IsInt() @Min(0) @Max(9) children: number = 0;
  @ApiPropertyOptional({ default: 0 }) @IsOptional() @Type(() => Number) @IsInt() @Min(0) @Max(9) infants: number = 0;
  @ApiPropertyOptional({ enum: CabinClass, description: 'optional cabin filter (FLT-12c)' })
  @IsOptional()
  @IsEnum(CabinClass)
  cabinClass?: CabinClass;
  @ApiPropertyOptional({ description: 'inclusive, fare per seat' }) @IsOptional() @Type(() => Number) @IsNumber() @Min(0) minPrice?: number;
  @ApiPropertyOptional({ description: 'inclusive, fare per seat' }) @IsOptional() @Type(() => Number) @IsNumber() @Min(0) maxPrice?: number;
  @ApiPropertyOptional({ enum: ['price', 'durationMinutes', 'departureTime'], default: 'price' })
  @IsOptional()
  @IsIn(['price', 'durationMinutes', 'departureTime'])
  declare sortBy?: string;
}

/** FLT-05: everything optional; airports only while the flight has no bookings. */
export class UpdateFlightDto {
  @ApiPropertyOptional({ example: 'CAI' }) @IsOptional() @Matches(IATA) originAirport?: string;
  @ApiPropertyOptional({ example: 'DXB' }) @IsOptional() @Matches(IATA) destinationAirport?: string;
  @ApiPropertyOptional({ example: '2026-12-20T16:00', description: 'LOCAL time at the departure airport' })
  @IsOptional()
  @Matches(LOCAL_DT, { message: 'departureLocal must be YYYY-MM-DDTHH:mm' })
  departureLocal?: string;
  @ApiPropertyOptional({ example: '2026-12-20T21:15', description: 'LOCAL time at the arrival airport' })
  @IsOptional()
  @Matches(LOCAL_DT, { message: 'arrivalLocal must be YYYY-MM-DDTHH:mm' })
  arrivalLocal?: string;
}

/** FLT-04/05: price and seat count of one cabin. */
export class UpdateCabinDto {
  @ApiPropertyOptional({ example: 260, description: 'new fare (> 0); existing bookings keep their price' })
  @IsOptional()
  @IsNumber()
  @Min(0.01)
  price?: number;

  @ApiPropertyOptional({ example: 160, description: 'new total seats; cannot go below booked + held' })
  @IsOptional()
  @IsInt()
  @Min(1)
  @Max(1000)
  totalSeats?: number;
}

/** FLT-29 */
export class FlightBookingsQueryDto extends PaginationQueryDto {
  @ApiPropertyOptional({ enum: ['CONFIRMED', 'CANCELLED'] })
  @IsOptional()
  @IsIn(['CONFIRMED', 'CANCELLED'])
  status?: 'CONFIRMED' | 'CANCELLED';
}

/** FLT-02/03: the airline moderator's own flights. */
export class MyFlightsQueryDto extends PaginationQueryDto {
  @ApiPropertyOptional({ enum: ['SCHEDULED', 'CANCELLED', 'DEPARTED'] })
  @IsOptional()
  @IsIn(['SCHEDULED', 'CANCELLED', 'DEPARTED'])
  status?: 'SCHEDULED' | 'CANCELLED' | 'DEPARTED';
}
