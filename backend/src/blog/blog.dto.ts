import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';
import { Transform } from 'class-transformer';
import {
  ArrayMaxSize,
  IsArray,
  IsEnum,
  IsIn,
  IsMongoId,
  IsNotEmpty,
  IsOptional,
  IsString,
  MaxLength,
} from 'class-validator';
import { PostStatus, ReportableType } from '../common/enums';
import { trim } from '../auth/dto/auth.dto';
import { PaginationQueryDto } from '../common/dto/pagination.dto';

export const MAX_TAGS = 5;
export const MAX_TAG_LENGTH = 30;

/** BLG-08: tags are stored trimmed + lowercase, duplicates removed, so "Cairo" and " cairo" are the same tag. */
const normaliseTags = ({ value }: { value: unknown }) =>
  Array.isArray(value)
    ? [...new Set(value.map((t) => (typeof t === 'string' ? t.trim().toLowerCase() : t)).filter((t) => t !== ''))]
    : value;

export class CreatePostDto {
  @ApiProperty({ example: 'Three days in Cairo', maxLength: 150 })
  @Transform(trim) @IsString() @IsNotEmpty() @MaxLength(150)
  title: string;

  @ApiProperty({ example: 'Day 1: the pyramids... Day 2: Khan el-Khalili...' })
  @Transform(trim) @IsString() @IsNotEmpty() @MaxLength(50000)
  body: string;

  @ApiPropertyOptional({ example: ['egypt', 'cairo'], description: `up to ${MAX_TAGS} tags, ${MAX_TAG_LENGTH} characters each` })
  @IsOptional() @Transform(normaliseTags) @IsArray() @ArrayMaxSize(MAX_TAGS, { message: `A post can have at most ${MAX_TAGS} tags` })
  @IsString({ each: true }) @MaxLength(MAX_TAG_LENGTH, { each: true, message: `Each tag can be at most ${MAX_TAG_LENGTH} characters` })
  tags?: string[];

  @ApiPropertyOptional({ enum: PostStatus, default: PostStatus.DRAFT })
  @IsOptional() @IsEnum(PostStatus)
  status?: PostStatus;
}

export class UpdatePostDto {
  @ApiPropertyOptional({ example: 'Three amazing days in Cairo' })
  @IsOptional() @Transform(trim) @IsString() @IsNotEmpty() @MaxLength(150)
  title?: string;

  @ApiPropertyOptional() @IsOptional() @Transform(trim) @IsString() @IsNotEmpty() @MaxLength(50000)
  body?: string;

  @ApiPropertyOptional({ example: ['egypt', 'food'] })
  @IsOptional() @Transform(normaliseTags) @IsArray() @ArrayMaxSize(MAX_TAGS, { message: `A post can have at most ${MAX_TAGS} tags` })
  @IsString({ each: true }) @MaxLength(MAX_TAG_LENGTH, { each: true, message: `Each tag can be at most ${MAX_TAG_LENGTH} characters` })
  tags?: string[];

  @ApiPropertyOptional({ enum: PostStatus, description: 'PUBLISHED publishes a draft' })
  @IsOptional() @IsEnum(PostStatus)
  status?: PostStatus;
}

export class PostsQueryDto extends PaginationQueryDto {
  @ApiPropertyOptional({ example: 'cairo', description: 'BLG-09 keyword in title, tags or author name' })
  @IsOptional() @Transform(trim) @IsString() @MaxLength(100)
  search?: string;

  @ApiPropertyOptional({ example: 'egypt', description: 'BLG-02/08 only posts with this tag' })
  @IsOptional() @Transform(({ value }) => (typeof value === 'string' ? value.trim().toLowerCase() : value)) @IsString()
  tag?: string;

  @ApiPropertyOptional({
    enum: ['interactionScore', 'publishedAt'],
    description: 'default: interactionScore (likes + comments) when searching, otherwise publishedAt (newest first)',
  })
  @IsOptional() @IsIn(['interactionScore', 'publishedAt'])
  declare sortBy?: string;
}

export class MyPostsQueryDto extends PaginationQueryDto {
  @ApiPropertyOptional({ enum: PostStatus }) @IsOptional() @IsEnum(PostStatus)
  status?: PostStatus;

  @ApiPropertyOptional({ enum: ['updatedAt', 'createdAt', 'publishedAt', 'likeCount'], default: 'updatedAt' })
  @IsOptional() @IsIn(['updatedAt', 'createdAt', 'publishedAt', 'likeCount'])
  declare sortBy?: string;
}

export class CommentDto {
  @ApiProperty({ example: 'Great tips, thanks!', minLength: 1, maxLength: 500 })
  @Transform(trim) @IsString() @IsNotEmpty({ message: 'Comment cannot be empty' }) @MaxLength(500, { message: 'Comment can be at most 500 characters' })
  content: string;
}

export class CreateReportDto {
  @ApiProperty({ enum: ReportableType, example: ReportableType.POST })
  @IsEnum(ReportableType)
  targetType: ReportableType;

  @ApiProperty({ example: '665f1c2b9a1b2c3d4e5f6a7b' }) @IsMongoId()
  targetId: string;

  @ApiProperty({ example: 'Spam / advertising', maxLength: 500 })
  @Transform(trim) @IsString() @IsNotEmpty() @MaxLength(500)
  reason: string;

  @ApiPropertyOptional({ maxLength: 1000 }) @IsOptional() @Transform(trim) @IsString() @MaxLength(1000)
  details?: string;
}
