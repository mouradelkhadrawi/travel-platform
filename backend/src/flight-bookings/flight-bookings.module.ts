import { Body, Controller, Get, HttpCode, Module, Param, Post, Query, StreamableFile } from '@nestjs/common';
import { ApiCookieAuth, ApiOperation, ApiProduces, ApiTags } from '@nestjs/swagger';
import { FlightBookingsService } from './flight-bookings.service';
import { FlightBookingRequestDto, MyFlightBookingsQueryDto } from './flight-bookings.dto';
import { AuthUser, CurrentUser, Roles } from '../common/decorators';
import { Role } from '../common/enums';
import { ParseObjectIdPipe } from '../common/pipes/parse-object-id.pipe';
import { PaymentsModule } from '../payments/payments.module';
import { ReferenceModule } from '../reference/reference.module';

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

  @Get(':id/cancellation-preview')
  @Roles(Role.USER)
  @ApiOperation({ summary: 'FLT-26 Refund amount if cancelled now (show before confirming)' })
  preview(@CurrentUser() u: AuthUser, @Param('id', ParseObjectIdPipe) id: string) {
    return this.service.cancellationPreview(u, id);
  }

  @Post(':id/cancel')
  @HttpCode(200)
  @Roles(Role.USER)
  @ApiOperation({ summary: 'FLT-26 Cancel a confirmed booking before departure, refund per airline tiers' })
  cancel(@CurrentUser() u: AuthUser, @Param('id', ParseObjectIdPipe) id: string) {
    return this.service.cancel(u, id);
  }

  @Get(':id/e-ticket')
  @Roles(Role.USER)
  @ApiProduces('application/pdf')
  @ApiOperation({ summary: 'FLT-23 Download the e-ticket (PDF) of a confirmed booking' })
  async eTicket(@CurrentUser() u: AuthUser, @Param('id', ParseObjectIdPipe) id: string) {
    const { filename, pdf } = await this.service.eTicket(u, id);
    return new StreamableFile(pdf, { type: 'application/pdf', disposition: `attachment; filename="${filename}"` });
  }
}

@Module({
  imports: [PaymentsModule, ReferenceModule],
  controllers: [FlightBookingsController],
  providers: [FlightBookingsService],
  exports: [FlightBookingsService],
})
export class FlightBookingsModule {}
