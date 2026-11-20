import { ConflictException, Injectable, Logger, NotFoundException } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { InjectConnection, InjectModel } from '@nestjs/mongoose';
import { Cron, CronExpression } from '@nestjs/schedule';
import { Connection, Model, Types } from 'mongoose';
import { HotelBooking, HotelBookingDocument } from './schemas/hotel-booking.schemas';
import { CreateHotelBookingDto } from './hotel-bookings.dto';
import { Hotel, Room, RoomNight } from '../hotels/schemas/hotel.schemas';
import { bad, parseStay, round2 } from '../hotels/stay';
import { AuthUser } from '../common/decorators';
import { BookingStatus } from '../common/enums';
import { referenceCode } from '../common/utils/reference-code';
import { NotificationsService } from '../notifications/notifications.module';
import { PaymentsService } from '../payments/payments.service';

const isDuplicateKey = (e: unknown) => (e as { code?: number }).code === 11000;

@Injectable()
export class HotelBookingsService {
  private readonly logger = new Logger(HotelBookingsService.name);

  constructor(
    @InjectModel(HotelBooking.name) private readonly bookings: Model<HotelBooking>,
    @InjectModel(Hotel.name) private readonly hotels: Model<Hotel>,
    @InjectModel(Room.name) private readonly rooms: Model<Room>,
    @InjectModel(RoomNight.name) private readonly nights: Model<RoomNight>,
    @InjectConnection() private readonly conn: Connection,
    private readonly config: ConfigService,
    private readonly notifications: NotificationsService,
    private readonly payments: PaymentsService,
  ) {}

  /**
   * HTL-16 + HTL-18: "proceed to payment" = validate, then hold ALL selected rooms together for
   * 10 minutes as one PENDING_PAYMENT reservation. All-or-nothing: if any room is taken, nothing is held.
   */
  async create(user: AuthUser, dto: CreateHotelBookingDto) {
    const stay = parseStay(dto.checkIn, dto.checkOut);

    // ---- HTL-16 rules on the request ----
    const ids = dto.rooms.map((r) => r.roomId);
    if (new Set(ids).size !== ids.length) bad(['rooms: the same room cannot be listed twice']);
    if (dto.rooms.reduce((s, r) => s + r.adults, 0) < 1) bad(['rooms: a reservation needs at least one adult']);
    dto.rooms.forEach((r, i) => {
      if (r.adults + (r.childAges?.length ?? 0) < 1) bad([`rooms.${i}: a room needs at least one guest`]);
    });

    const hotel = await this.hotels.findOne({ _id: dto.hotelId, isActive: true }).lean();
    if (!hotel) throw new NotFoundException('Hotel not found or not bookable');

    // rooms come from the database, never from the client: price and occupancy are trusted only from here
    const rooms = await this.rooms.find({ _id: { $in: ids }, hotelId: hotel._id, isActive: true }).lean();
    const byId = new Map(rooms.map((r) => [String(r._id), r]));
    const missing = ids.filter((id) => !byId.has(id));
    if (missing.length) bad(missing.map((id) => `rooms: room ${id} is not an active room of this hotel`));

    dto.rooms.forEach((g, i) => {
      const room = byId.get(g.roomId)!;
      if (g.adults + (g.childAges?.length ?? 0) > room.maxOccupancy) {
        bad([`rooms.${i}: room ${room.roomNumber} holds at most ${room.maxOccupancy} guest(s)`]);
      }
    });

    // every night inside the room's availability ranges (HTL-04)
    const outside = rooms.filter((room) => !stay.dates.every((d) => room.availability.some((a) => a.from <= d && a.to >= d)));
    if (outside.length) {
      throw new ConflictException({
        message: 'Some rooms are not offered for the whole stay',
        details: outside.map((r) => `room ${r.roomNumber}`),
      });
    }

    // expired holds must not block the unique index
    await this.expireHolds();

    // friendly message; the unique index inside the transaction is the real protection
    const taken = await this.nights
      .find({ roomId: { $in: rooms.map((r) => r._id) }, date: { $gte: stay.checkIn, $lte: stay.lastNight } }, 'roomId')
      .lean();
    if (taken.length) {
      const numbers = [...new Set(taken.map((n) => byId.get(String(n.roomId))!.roomNumber))];
      throw new ConflictException({
        message: 'Some rooms are not free for these dates. Nothing was held.',
        details: numbers.map((n) => `room ${n}`),
      });
    }

    // ---- prices are snapshots taken now (HTL-05) ----
    const booked = dto.rooms.map((g) => {
      const room = byId.get(g.roomId)!;
      return {
        roomId: room._id,
        roomNumber: room.roomNumber,
        roomType: room.roomType,
        adults: g.adults,
        childAges: g.childAges ?? [],
        pricePerNight: room.pricePerNight,
        subtotal: round2(room.pricePerNight * stay.nights),
      };
    });
    const totalPrice = round2(booked.reduce((s, r) => s + r.subtotal, 0));
    const holdMinutes = this.config.get<number>('booking.holdMinutes')!;
    const holdExpiresAt = new Date(Date.now() + holdMinutes * 60_000);
    const policySnapshot = {
      hotel: hotel.name,
      checkInTime: hotel.checkInTime,
      checkOutTime: hotel.checkOutTime,
      policyVersion: hotel.policyVersion,
      cancellationTiers: (hotel.cancellationTiers ?? []).map((t) => ({ minDaysBefore: t.minDaysBefore, refundPercent: t.refundPercent })),
    };

    // ---- one transaction: the reservation and ALL its nights, or nothing ----
    for (let attempt = 0; attempt < 3; attempt++) {
      const session = await this.conn.startSession();
      try {
        let created: HotelBookingDocument | undefined;
        await session.withTransaction(async () => {
          const [booking] = await this.bookings.create(
            [
              {
                userId: new Types.ObjectId(user.id),
                hotelId: hotel._id,
                hotelName: hotel.name,
                reference: referenceCode('HT'),
                rooms: booked,
                checkIn: stay.checkIn,
                checkOut: stay.checkOut,
                nights: stay.nights,
                totalPrice,
                currency: this.config.get<string>('booking.platformCurrency')!,
                status: BookingStatus.PENDING_PAYMENT,
                holdExpiresAt,
                policySnapshot,
              },
            ],
            { session },
          );
          const heldNights = booked.flatMap((r) =>
            stay.dates.map((date) => ({
              roomId: r.roomId,
              hotelId: hotel._id,
              date,
              kind: 'HELD',
              bookingId: booking._id,
              expiresAt: holdExpiresAt,
            })),
          );
          await this.nights.insertMany(heldNights, { session }); // unique {roomId, date}: a taken night fails here
          await this.rooms.updateMany({ _id: { $in: ids } }, { everReserved: true }, { session });
          created = booking;
        });
        return created!;
      } catch (e) {
        if (isDuplicateKey(e)) {
          if (/reference/i.test(String((e as Error).message))) continue; // reference collision: new code, retry
          throw new ConflictException('A selected room was just taken by another reservation. Nothing was held.');
        }
        throw e;
      } finally {
        await session.endSession();
      }
    }
    throw new ConflictException('Could not create the reservation, please try again');
  }

  /**
   * Every minute: PENDING_PAYMENT past its hold -> EXPIRED, nights released (HTL-18, GEN-11).
   * The status condition makes it safe against a payment confirming at the same moment:
   * only ONE of them can move the booking out of PENDING_PAYMENT.
   */
  @Cron(CronExpression.EVERY_MINUTE)
  async expireHolds() {
    let n = 0;
    for (;;) {
      const b = await this.bookings.findOneAndUpdate(
        { status: BookingStatus.PENDING_PAYMENT, holdExpiresAt: { $lte: new Date() } },
        { status: BookingStatus.EXPIRED },
        { new: true },
      );
      if (!b) break;
      await this.nights.deleteMany({ bookingId: b._id, kind: 'HELD' });
      await this.payments.cancelForExpiredBooking(b.paymentId);
      await this.notifications.notify(b.userId, {
        type: 'BOOKING_EXPIRED',
        title: `Reservation ${b.reference} expired`,
        message: 'Payment was not completed within 10 minutes, so the rooms were released.',
        link: `/bookings/hotels/${b.id}`,
      });
      n++;
    }
    if (n) this.logger.log(`Expired ${n} hotel hold(s)`);
  }
}