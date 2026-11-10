import { Body, Controller, Get, HttpCode, Module, Param, Post, Query } from '@nestjs/common';
import { ApiCookieAuth, ApiOperation, ApiTags } from '@nestjs/swagger';
import { FlightBookingsService } from './flight-bookings.service';
import { FlightBookingRequestDto, MyFlightBookingsQueryDto } from './flight-bookings.dto';
import { AuthUser, CurrentUser, Roles } from '../common/decorators';
import { Role } from '../common/enums';
import { ParseObjectIdPipe } from '../common/pipes/parse-object-id.pipe';

@ApiTags('Flight bookings')
@ApiCookieAuth()
@Controller('flight-bookings')
export class FlightBookingsController {
  constructor(private readonly service: FlightBookingsService) {}

  @Post()
  @HttpCode(200)
  @Roles(Role.USER)
  @ApiOperation({ summary: 'FLT-19/21 Validate passengers & baggage and get the booking summary (reserves nothing)' })
  summary(@Body() dto: FlightBookingRequestDto) {
    return this.service.summary(dto);
  }

  @Post('hold')
  @Roles(Role.USER)
  @ApiOperation({ summary: 'FLT-22 Proceed to payment: reserve seats atomically -> Pending Payment for 10 min' })
  hold(@CurrentUser() u: AuthUser, @Body() dto: FlightBookingRequestDto) {
    return this.service.hold(u, dto);
  }

  @Get()
  @Roles(Role.USER)
  @ApiOperation({ summary: 'FLT-25 My flight bookings (group = UPCOMING | PAST | CANCELLED)' })
  list(@CurrentUser() u: AuthUser, @Query() q: MyFlightBookingsQueryDto) {
    return this.service.listMine(u, q);
  }

  @Get(':id')
  @Roles(Role.USER, Role.ADMIN, Role.AIRLINE_MODERATOR)
  @ApiOperation({ summary: 'FLT-25 Booking details (owner, admin, or that airline\'s moderator - ACC-11)' })
  get(@CurrentUser() u: AuthUser, @Param('id', ParseObjectIdPipe) id: string) {
    return this.service.getOne(u, id);
  }

  @Post(':id/cancel')
  @Roles(Role.USER)
  @ApiOperation({ summary: 'FLT-26 Cancel per airline tiers + refund [TODO]' })
  cancel(@CurrentUser() u: AuthUser, @Param('id', ParseObjectIdPipe) id: string) {
    return this.service.cancel(u, id);
  }

  @Get(':id/e-ticket')
  @Roles(Role.USER)
  @ApiOperation({ summary: 'FLT-23 E-ticket PDF for a confirmed booking [TODO]' })
  eTicket(@CurrentUser() u: AuthUser, @Param('id', ParseObjectIdPipe) id: string) {
    return this.service.eTicket(u, id);
  }
}

@Module({
  controllers: [FlightBookingsController],
  providers: [FlightBookingsService],
  exports: [FlightBookingsService],
})
export class FlightBookingsModule {}
