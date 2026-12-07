import { Body, Controller, Delete, Get, Ip, Module, Param, ParseEnumPipe, Patch, Post, Query } from '@nestjs/common';
import { ApiCookieAuth, ApiOperation, ApiParam, ApiTags } from '@nestjs/swagger';
import { AdminService } from './admin.service';
import {
  AccountsQueryDto,
  AdminBookingsQueryDto,
  AdminResetPasswordDto,
  AuditQueryDto,
  CreateModeratorDto,
  ReasonDto,
  ProvidersQueryDto,
  ReportsQueryDto,
  ResolveReportDto,
} from './admin.dto';
import { AuthUser, CurrentUser, Roles } from '../common/decorators';
import { ProviderType, Role } from '../common/enums';
import { ParseObjectIdPipe } from '../common/pipes/parse-object-id.pipe';
import { AuditService } from '../audit/audit.module';
import { HotelBookingsModule } from '../hotel-bookings/hotel-bookings.module';
import { UsersModule } from '../users/users.module';

@ApiTags('Admin')
@ApiCookieAuth()
@Roles(Role.ADMIN) // applies to every route in this controller
@Controller('admin')
export class AdminController {
  constructor(
    private readonly admin: AdminService,
    private readonly audit: AuditService,
  ) {}

  @Post('moderators')
  @ApiOperation({ summary: 'ACC-13 Create an airline or hotel moderator account' })
  createModerator(@CurrentUser() u: AuthUser, @Body() dto: CreateModeratorDto, @Ip() ip: string) {
    return this.admin.createModerator(u, dto, ip);
  }

  @Get('accounts')
  @ApiOperation({ summary: 'ACC-14 List / filter / search accounts' })
  accounts(@Query() q: AccountsQueryDto) {
    return this.admin.listAccounts(q);
  }

  @Patch('accounts/:id/suspend')
  @ApiOperation({ summary: 'ACC-15/16 Suspend a user or moderator (logs them out immediately)' })
  suspend(@CurrentUser() u: AuthUser, @Param('id', ParseObjectIdPipe) id: string, @Body() dto: ReasonDto, @Ip() ip: string) {
    return this.admin.setAccountStatus(u, id, true, dto.reason, ip);
  }

  @Patch('accounts/:id/reactivate')
  @ApiOperation({ summary: 'ACC-15/16 Reactivate a suspended account' })
  reactivate(@CurrentUser() u: AuthUser, @Param('id', ParseObjectIdPipe) id: string, @Ip() ip: string) {
    return this.admin.setAccountStatus(u, id, false, undefined, ip);
  }

  @Post('users/:id/reset-password')
  @ApiOperation({ summary: 'ACC-07a Admin-assisted password reset (sets a temporary password)' })
  resetPassword(
    @CurrentUser() u: AuthUser,
    @Param('id', ParseObjectIdPipe) id: string,
    @Body() dto: AdminResetPasswordDto,
    @Ip() ip: string,
  ) {
    return this.admin.resetPassword(u, id, dto.temporaryPassword, ip);
  }

  @Patch('providers/:type/:id/deactivate')
  @ApiParam({ name: 'type', enum: ProviderType })
  @ApiOperation({ summary: 'ACC-15 Deactivate a hotel/airline (hidden from search, confirmed bookings stay valid)' })
  deactivateProvider(
    @CurrentUser() u: AuthUser,
    @Param('type', new ParseEnumPipe(ProviderType)) type: ProviderType,
    @Param('id', ParseObjectIdPipe) id: string,
    @Ip() ip: string,
  ) {
    return this.admin.setProviderActive(u, type, id, false, ip);
  }

  @Patch('providers/:type/:id/reactivate')
  @ApiParam({ name: 'type', enum: ProviderType })
  @ApiOperation({ summary: 'ACC-15 Reactivate a hotel/airline' })
  reactivateProvider(
    @CurrentUser() u: AuthUser,
    @Param('type', new ParseEnumPipe(ProviderType)) type: ProviderType,
    @Param('id', ParseObjectIdPipe) id: string,
    @Ip() ip: string,
  ) {
    return this.admin.setProviderActive(u, type, id, true, ip);
  }

  @Get('providers')
  @ApiOperation({ summary: 'ACC-15 List airlines or hotels (active and inactive) with search' })
  providers(@Query() q: ProvidersQueryDto) {
    return this.admin.listProviders(q);
  }

  @Get('bookings')
  @ApiOperation({ summary: 'ACC-17 Inspect all platform bookings' })
  bookings(@Query() q: AdminBookingsQueryDto) {
    return this.admin.listBookings(q);
  }

  @Get('reports')
  @ApiOperation({ summary: 'GEN-09/10 List content reports' })
  reports(@Query() q: ReportsQueryDto) {
    return this.admin.listReports(q);
  }

  @Patch('reports/:id')
  @ApiOperation({ summary: 'GEN-10 Resolve a report: dismiss, hide or delete the content' })
  resolveReport(
    @CurrentUser() u: AuthUser,
    @Param('id', ParseObjectIdPipe) id: string,
    @Body() dto: ResolveReportDto,
    @Ip() ip: string,
  ) {
    return this.admin.resolveReport(u, id, dto, ip);
  }

  @Patch('content/:type/:id/hide')
  @ApiParam({ name: 'type', enum: ['post', 'comment', 'review', 'itinerary'] })
  @ApiOperation({ summary: 'GEN-10 Hide content directly (visible only to its author and admins)' })
  hideContent(
    @CurrentUser() u: AuthUser,
    @Param('type') type: string,
    @Param('id', ParseObjectIdPipe) id: string,
    @Ip() ip: string,
  ) {
    return this.admin.setContentHidden(u, type, id, true, ip);
  }

  @Patch('content/:type/:id/unhide')
  @ApiParam({ name: 'type', enum: ['post', 'comment', 'review', 'itinerary'] })
  @ApiOperation({ summary: 'GEN-10 Make hidden content visible again' })
  unhideContent(
    @CurrentUser() u: AuthUser,
    @Param('type') type: string,
    @Param('id', ParseObjectIdPipe) id: string,
    @Ip() ip: string,
  ) {
    return this.admin.setContentHidden(u, type, id, false, ip);
  }

  @Delete('content/:type/:id')
  @ApiParam({ name: 'type', enum: ['post', 'comment', 'review', 'itinerary'] })
  @ApiOperation({ summary: 'GEN-10 Delete inappropriate content' })
  deleteContent(
    @CurrentUser() u: AuthUser,
    @Param('type') type: string,
    @Param('id', ParseObjectIdPipe) id: string,
    @Ip() ip: string,
  ) {
    return this.admin.deleteContent(u, type, id, ip);
  }

  @Get('audit-logs')
  @ApiOperation({ summary: 'GEN-07 Administrative audit log' })
  auditLogs(@Query() q: AuditQueryDto) {
    return this.audit.list(q);
  }
}

@Module({
  imports: [UsersModule, HotelBookingsModule],
  controllers: [AdminController],
  providers: [AdminService],
})
export class AdminModule {}
