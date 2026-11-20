import { Body, Controller, Delete, Get, Module, Param, Patch, Post, Query } from '@nestjs/common';
import { ApiCookieAuth, ApiOperation, ApiTags } from '@nestjs/swagger';
import { AuthUser, CurrentUser, Roles } from '../common/decorators';
import { Role } from '../common/enums';
import { ParseObjectIdPipe } from '../common/pipes/parse-object-id.pipe';
import { todo } from '../common/utils/todo';
import { PaymentsModule } from '../payments/payments.module';
import { CreateHotelBookingDto, MyHotelBookingsQueryDto } from './hotel-bookings.dto';
import { HotelBookingsService } from './hotel-bookings.service';
import { CreateReviewDto, UpdateReviewDto } from './reviews.dto';
import { ReviewsService } from './reviews.service';

/**
 * HOTEL BOOKINGS - owner: Karim
 * HTL-16/18: HotelBookingsService.create() holds all rooms in one transaction (RoomNight HELD, unique {roomId,date}).
 * Payments (PaymentsModule) confirm the booking: HELD -> BOOKED. Expiry: HotelBookingsService.expireHolds() (cron).
 * HTL-20/21: my reservations, details, cancellation preview and cancellation with refund per the hotel tiers.
 * HTL-23/24: completion job + reviews (ReviewsService, one review per completed reservation).
 */
@ApiTags('Hotel bookings')
@ApiCookieAuth()
@Controller()
export class HotelBookingsController {
  constructor(private readonly service: HotelBookingsService, private readonly reviews: ReviewsService) {}

  @Post('hotel-bookings')
  @Roles(Role.USER)
  @ApiOperation({ summary: 'HTL-16/18 Proceed to payment: hold all rooms together for 10 min' })
  create(@CurrentUser() u: AuthUser, @Body() dto: CreateHotelBookingDto) {
    return this.service.create(u, dto);
  }

  @Get('hotel-bookings')
  @Roles(Role.USER)
  @ApiOperation({ summary: 'HTL-20 My reservations (group = UPCOMING / PAST / CANCELLED)' })
  list(@CurrentUser() u: AuthUser, @Query() q: MyHotelBookingsQueryDto) {
    return this.service.listMine(u, q);
  }

  @Get('hotel-bookings/:id')
  @Roles(Role.USER)
  @ApiOperation({ summary: 'HTL-20 Reservation details (owner only)' })
  get(@CurrentUser() u: AuthUser, @Param('id', ParseObjectIdPipe) id: string) {
    return this.service.getOne(u, id);
  }

  @Get('hotel-bookings/:id/cancellation-preview')
  @Roles(Role.USER)
  @ApiOperation({ summary: 'HTL-21 Refund the user would get if they cancelled now' })
  cancellationPreview(@CurrentUser() u: AuthUser, @Param('id', ParseObjectIdPipe) id: string) {
    return this.service.cancellationPreview(u, id);
  }

  @Post('hotel-bookings/:id/cancel')
  @Roles(Role.USER)
  @ApiOperation({ summary: 'HTL-21 Cancel the whole reservation before check-in, refund per the hotel tiers' })
  cancel(@CurrentUser() u: AuthUser, @Param('id', ParseObjectIdPipe) id: string) {
    return this.service.cancel(u, id);
  }

  @Post('hotel-bookings/:id/review')
  @Roles(Role.USER)
  @ApiOperation({ summary: 'HTL-23 Rate 1-5 + optional review (<= 1000 chars), once per Completed reservation' })
  review(@CurrentUser() u: AuthUser, @Param('id', ParseObjectIdPipe) id: string, @Body() dto: CreateReviewDto) {
    return this.reviews.create(u, id, dto);
  }

  @Patch('reviews/:id')
  @Roles(Role.USER)
  @ApiOperation({ summary: 'HTL-23 Edit my review' })
  editReview(@CurrentUser() u: AuthUser, @Param('id', ParseObjectIdPipe) id: string, @Body() dto: UpdateReviewDto) {
    return this.reviews.update(u, id, dto);
  }

  @Delete('reviews/:id')
  @Roles(Role.USER)
  @ApiOperation({ summary: 'HTL-23 Delete my review' })
  deleteReview(@CurrentUser() u: AuthUser, @Param('id', ParseObjectIdPipe) id: string) {
    return this.reviews.remove(u, id);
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
  providers: [HotelBookingsService, ReviewsService],
  exports: [HotelBookingsService, ReviewsService],
})
export class HotelBookingsModule {}