import { Body, Controller, Delete, Get, Module, Param, Patch, Post, Query } from '@nestjs/common';
import { ApiCookieAuth, ApiOperation, ApiTags } from '@nestjs/swagger';
import { Roles } from '../common/decorators';
import { Role } from '../common/enums';
import { ParseObjectIdPipe } from '../common/pipes/parse-object-id.pipe';
import { todo } from '../common/utils/todo';

/**
 * HOTEL BOOKINGS - owner: ______
 * HTL-16 rules: same hotel, same dates, guests assigned per room (adults + children 0-17 <= maxOccupancy),
 * >= 1 adult per reservation, total = sum(nights x room price). check-out > check-in, check-in not in the past.
 * HTL-18 recipe (10-minute hold, all-or-nothing, concurrency-safe):
 *   const session = await connection.startSession();
 *   await session.withTransaction(async () => {
 *     const booking = await HotelBooking.create([{ ..., status: PENDING_PAYMENT, holdExpiresAt }], { session });
 *     // one RoomNight per room per night; the UNIQUE {roomId,date} index rejects overlaps
 *     await RoomNight.insertMany(nights.map(d => ({ roomId, hotelId, date: d, kind: 'HELD', bookingId, expiresAt })), { session });
 *   });
 *   // duplicate key error (code 11000) -> throw ConflictException('Room no longer available')
 * On payment success: RoomNight kind HELD -> BOOKED. On expiry/cancel: delete that booking's RoomNights.
 * Add @Crons like FlightBookingsService: expireHolds() and CONFIRMED -> COMPLETED after check-out (HTL-23).
 * Payments are DONE (PaymentsModule): confirmation already turns this booking's RoomNights HELD -> BOOKED.
 *   - booking needs: status PENDING_PAYMENT, holdExpiresAt, totalPrice, currency, reference, policySnapshot
 *     (hotel cancellationTiers + checkInTime/checkOutTime) - the payment endpoints work for type "hotel" as-is
 *   - on expiry: delete the booking's RoomNights + PaymentsService.cancelForExpiredBooking(b.paymentId)
 *   - on cancellation (HTL-21): PaymentsService.refund({ bookingType: 'hotel', bookingId, percent, reason }) - copy FlightBookingsService.cancel()
 *   - import PaymentsModule in this module to inject PaymentsService
 * Also check every night is inside one of room.availability (HTL-04).
 */
@ApiTags('Hotel bookings')
@ApiCookieAuth()
@Controller()
export class HotelBookingsController {
  @Post('hotel-bookings')
  @Roles(Role.USER)
  @ApiOperation({ summary: 'HTL-16/18 Proceed to payment: hold all rooms together for 10 min [TODO]' })
  create(@Body() _d: Record<string, unknown>) {
    return todo('HTL-16/18');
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

@Module({ controllers: [HotelBookingsController] })
export class HotelBookingsModule {}
