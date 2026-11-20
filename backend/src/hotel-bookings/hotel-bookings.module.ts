import { Body, Controller, Delete, Get, Module, Param, Patch, Post, Query } from '@nestjs/common';
import { ApiCookieAuth, ApiOperation, ApiTags } from '@nestjs/swagger';
import { AuthUser, CurrentUser, Roles } from '../common/decorators';
import { Role } from '../common/enums';
import { ParseObjectIdPipe } from '../common/pipes/parse-object-id.pipe';
import { todo } from '../common/utils/todo';
import { PaymentsModule } from '../payments/payments.module';
import { CreateHotelBookingDto } from './hotel-bookings.dto';
import { HotelBookingsService } from './hotel-bookings.service';

/**
 * HOTEL BOOKINGS - owner: Karim
 * HTL-16/18: HotelBookingsService.create() holds all rooms in one transaction (RoomNight HELD, unique {roomId,date}).
 * Payments (PaymentsModule) confirm the booking: HELD -> BOOKED. Expiry: HotelBookingsService.expireHolds() (cron).
 */
@ApiTags('Hotel bookings')
@ApiCookieAuth()
@Controller()
export class HotelBookingsController {
  constructor(private readonly service: HotelBookingsService) {}

  @Post('hotel-bookings')
  @Roles(Role.USER)
  @ApiOperation({ summary: 'HTL-16/18 Proceed to payment: hold all rooms together for 10 min' })
  create(@CurrentUser() u: AuthUser, @Body() dto: CreateHotelBookingDto) {
    return this.service.create(u, dto);
  }

  @Get('hotel-bookings')
  @Roles(Role.USER)
  @ApiOperation({ summary: 'HTL-20 My reservations (Upcoming / Past / Cancelled) [TODO]' })
  list(@Query() _q: Record<string, unknown>) {
    return todo('HTL-20');
  }

  @Get('hotel-bookings/:id')
  @Roles(Role.USER)
  @ApiOperation({ summary: 'HTL-20 Booking details (owner only) [TODO]' })
  get(@Param('id', ParseObjectIdPipe) _id: string) {
    return todo('HTL-20');
  }

  @Post('hotel-bookings/:id/cancel')
  @Roles(Role.USER)
  @ApiOperation({ summary: 'HTL-21 Cancel whole reservation before check-in, refund per tiers [TODO]' })
  cancel(@Param('id', ParseObjectIdPipe) _id: string) {
    return todo('HTL-21');
  }

  @Post('hotel-bookings/:id/review')
  @Roles(Role.USER)
  @ApiOperation({ summary: 'HTL-23 Rate 1-5 + optional review (<= 1000 chars) once per Completed reservation [TODO]' })
  review(@Param('id', ParseObjectIdPipe) _id: string, @Body() _d: Record<string, unknown>) {
    return todo('HTL-23', 'recalculate hotel.averageRating / ratingCount');
  }

  @Patch('reviews/:id')
  @Roles(Role.USER)
  @ApiOperation({ summary: 'HTL-23 Edit my review [TODO]' })
  editReview(@Param('id', ParseObjectIdPipe) _id: string, @Body() _d: Record<string, unknown>) {
    return todo('HTL-23');
  }

  @Delete('reviews/:id')
  @Roles(Role.USER)
  @ApiOperation({ summary: 'HTL-23 Delete my review [TODO]' })
  deleteReview(@Param('id', ParseObjectIdPipe) _id: string) {
    return todo('HTL-23');
  }

  @Post('reviews/:id/reply')
  @Roles(Role.HOTEL_MODERATOR)
  @ApiOperation({ summary: 'HTL-26 (Optional) Moderator reply [TODO]' })
  reply(@Param('id', ParseObjectIdPipe) _id: string, @Body() _d: Record<string, unknown>) {
    return todo('HTL-26');
  }
}

@Module({
  imports: [PaymentsModule],
  controllers: [HotelBookingsController],
  providers: [HotelBookingsService],
  exports: [HotelBookingsService],
})
export class HotelBookingsModule {}