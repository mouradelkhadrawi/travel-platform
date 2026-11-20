import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';
import { Transform, Type } from 'class-transformer';
import { IsInt, IsOptional, IsString, Max, MaxLength, Min } from 'class-validator';
import { trim } from '../auth/dto/auth.dto';

/** HTL-23: one rating per completed reservation. */
export class CreateReviewDto {
  @ApiProperty({ example: 5, description: 'Rating 1-5' })
  @IsInt() @Min(1) @Max(5)
  rating!: number;

  @ApiPropertyOptional({ example: 'Clean rooms and friendly staff.', description: 'Optional, at most 1000 characters' })
  @IsOptional() @Transform(trim) @IsString() @MaxLength(1000)
  text?: string;
}

/** HTL-23: edit. Send at least one field. An empty text removes the review text. */
export class UpdateReviewDto {
  @ApiPropertyOptional({ example: 4 })
  @IsOptional() @IsInt() @Min(1) @Max(5)
  rating?: number;

  @ApiPropertyOptional({ example: 'Updated: breakfast was great too.' })
  @IsOptional() @Transform(trim) @IsString() @MaxLength(1000)
  text?: string;
}

/** HTL-24 */
export class ReviewsQueryDto {
  @ApiPropertyOptional({ example: 1, default: 1 })
  @IsOptional() @Type(() => Number) @IsInt() @Min(1)
  page?: number;

  @ApiPropertyOptional({ example: 10, default: 10 })
  @IsOptional() @Type(() => Number) @IsInt() @Min(1) @Max(50)
  limit?: number;
}