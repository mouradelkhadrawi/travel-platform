import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';
import { Transform, Type } from 'class-transformer';
import { ArrayMaxSize, IsArray, IsInt, IsNotEmpty, IsNumber, IsOptional, IsString, Matches, Max, MaxLength, Min, ValidateNested } from 'class-validator';
import { trim } from '../auth/dto/auth.dto';

/** FLT-01: admin creates; moderator edits name, code, logo. */
export class CreateAirlineDto {
  @ApiProperty({ example: 'Nile Air' }) @Transform(trim) @IsString() @IsNotEmpty() @MaxLength(100) name: string;
  @ApiProperty({ example: 'NP', description: '2-3 letter/digit airline code' })
  @Matches(/^[A-Z0-9]{2,3}$/i, { message: 'code must be 2-3 letters or digits' })
  code: string;
}

export class UpdateAirlineDto {
  @ApiPropertyOptional() @IsOptional() @Transform(trim) @IsString() @IsNotEmpty() @MaxLength(100) name?: string;
  @ApiPropertyOptional() @IsOptional() @Matches(/^[A-Z0-9]{2,3}$/i, { message: 'code must be 2-3 letters or digits' }) code?: string;
}

/** FLT-08 (free allowance per cabin is set on each flight's cabins - FLT-04) */
export class BaggagePolicyDto {
  @ApiProperty({ example: 40, description: 'Price per extra bag (> 0), platform currency' })
  @IsNumber()
  @Min(0.01)
  pricePerBag: number;

  @ApiProperty({ example: 2, description: 'Max extra bags per passenger (>= 0)' })
  @IsInt()
  @Min(0)
  @Max(20)
  maxExtraBagsPerPassenger: number;
}

export class RefundTierDto {
  @ApiProperty({ example: 7, description: 'Days before departure (integer >= 0), unique' })
  @IsInt()
  @Min(0)
  minDaysBefore: number;

  @ApiProperty({ example: 100 }) @IsNumber() @Min(0) @Max(100) refundPercent: number;
}

/** FLT-09 / HTL-10 */
export class CancellationPolicyDto {
  @ApiProperty({ type: [RefundTierDto], example: [{ minDaysBefore: 7, refundPercent: 100 }, { minDaysBefore: 2, refundPercent: 50 }] })
  @IsArray()
  @ArrayMaxSize(20)
  @ValidateNested({ each: true })
  @Type(() => RefundTierDto)
  tiers: RefundTierDto[];
}
