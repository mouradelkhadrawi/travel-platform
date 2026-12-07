import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';
import { IsDateString, IsEmail, IsEnum, IsIn, IsMongoId, IsNotEmpty, IsOptional, IsString, Matches, MaxLength } from 'class-validator';
import { PASSWORD_MESSAGE, PASSWORD_REGEX } from '../auth/password.util';
import { AccountStatus, ProviderType, ReportStatus, Role } from '../common/enums';
import { trim, trimLower } from '../auth/dto/auth.dto';
import { Transform } from 'class-transformer';
import { PaginationQueryDto } from '../common/dto/pagination.dto';

/** ACC-13: moderator linked to exactly one EXISTING airline/hotel (admin creates the provider first). */
export class CreateModeratorDto {
  @ApiProperty({ example: 'Omar Hassan' }) @Transform(trim) @IsString() @IsNotEmpty() @MaxLength(100) name: string;
  @ApiProperty({ example: 'omar@nileair.com' }) @Transform(trimLower) @IsEmail() email: string;

  @ApiProperty({ enum: [Role.AIRLINE_MODERATOR, Role.HOTEL_MODERATOR] })
  @IsIn([Role.AIRLINE_MODERATOR, Role.HOTEL_MODERATOR])
  role: Role.AIRLINE_MODERATOR | Role.HOTEL_MODERATOR;

  @ApiProperty({ description: 'Airline id (airline moderator) or hotel id (hotel moderator)' })
  @IsMongoId()
  providerId: string;

  @ApiProperty({ example: 'Temp1234', description: 'Must be changed at first login' })
  @Matches(PASSWORD_REGEX, { message: PASSWORD_MESSAGE })
  temporaryPassword: string;
}

export class AccountsQueryDto extends PaginationQueryDto {
  @ApiPropertyOptional({ enum: Role }) @IsOptional() @IsEnum(Role) role?: Role;
  @ApiPropertyOptional({ enum: AccountStatus }) @IsOptional() @IsEnum(AccountStatus) status?: AccountStatus;
  @ApiPropertyOptional({ description: 'ACC-14 search by name or email' }) @IsOptional() @IsString() search?: string;
}

export class ReasonDto {
  @ApiPropertyOptional() @IsOptional() @IsString() @MaxLength(500) reason?: string;
}

/** ACC-07a: admin sets a temporary password; user must change it after logging in. */
export class AdminResetPasswordDto {
  @ApiProperty() @Matches(PASSWORD_REGEX, { message: PASSWORD_MESSAGE }) temporaryPassword: string;
}

export class ResolveReportDto {
  @ApiProperty({ enum: [ReportStatus.DISMISSED, ReportStatus.CONTENT_HIDDEN, ReportStatus.CONTENT_DELETED] })
  @IsIn([ReportStatus.DISMISSED, ReportStatus.CONTENT_HIDDEN, ReportStatus.CONTENT_DELETED])
  action: ReportStatus;

  @ApiPropertyOptional() @IsOptional() @IsString() @MaxLength(500) note?: string;
}

export class ReportsQueryDto extends PaginationQueryDto {
  @ApiPropertyOptional({ enum: ReportStatus }) @IsOptional() @IsEnum(ReportStatus) status?: ReportStatus;
}

export class AuditQueryDto extends PaginationQueryDto {
  @ApiPropertyOptional() @IsOptional() @IsString() action?: string;
  @ApiPropertyOptional() @IsOptional() @IsMongoId() actorId?: string;
}

export class AdminBookingsQueryDto extends PaginationQueryDto {
  @ApiPropertyOptional({ enum: ['flight', 'hotel'] }) @IsOptional() @IsIn(['flight', 'hotel']) type?: 'flight' | 'hotel';
  @ApiPropertyOptional() @IsOptional() @IsString() status?: string;
  @ApiPropertyOptional() @IsOptional() @IsMongoId() userId?: string;
  @ApiPropertyOptional({ example: '2026-12-01', description: 'travel date from (departure / check-in)' })
  @IsOptional()
  @IsDateString()
  dateFrom?: string;
  @ApiPropertyOptional({ example: '2026-12-31' }) @IsOptional() @IsDateString() dateTo?: string;
}

/** ACC-15: list airlines / hotels (active and inactive) so the admin can (de)activate them. */
export class ProvidersQueryDto extends PaginationQueryDto {
  @ApiProperty({ enum: ProviderType }) @IsEnum(ProviderType) type: ProviderType;
  @ApiPropertyOptional({ description: 'search by name (and code for airlines)' }) @IsOptional() @IsString() @MaxLength(100) search?: string;
  @ApiPropertyOptional({ enum: ['true', 'false'] }) @IsOptional() @IsIn(['true', 'false']) active?: 'true' | 'false';
}
