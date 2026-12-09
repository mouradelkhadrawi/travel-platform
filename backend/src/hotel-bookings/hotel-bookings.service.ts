import { ConflictException, Injectable, Logger, NotFoundException } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { InjectConnection, InjectModel } from '@nestjs/mongoose';
import { Cron, CronExpression } from '@nestjs/schedule';
import { Connection, FilterQuery, Model, Types } from 'mongoose';
import { HotelBooking, HotelBookingDocument, Review } from './schemas/hotel-booking.schemas';
import { BookingGroup, CreateHotelBookingDto, MyHotelBookingsQueryDto } from './hotel-bookings.dto';
import { Hotel, Room, RoomNight } from '../hotels/schemas/hotel.schemas';
import { bad, parseStay, round2 } from '../hotels/stay';
import { AuthUser } from '../common/decorators';
import { BookingStatus } from '../common/enums';
import { assertOwner } from '../common/guards/roles.guard';
import { referenceCode } from '../common/utils/reference-code';
import { daysUntil, money, refundPercentFor, Tier } from '../common/utils/refund';
import { NotificationsService } from '../notifications/notifications.module';
import { PaymentsService } from '../payments/payments.service';

const isDuplicateKey = (e: unknown) => (e as { code?: number }).code === 11000;

@Injectable()
export class HotelBookingsService {
  private readonly logger = new Logger(HotelBookingsService.name);

  constructor(
    @InjectModel(HotelBooking.name) private readonly bookings: Model<HotelBooking>,
    @InjectModel(Review.name) private readonly reviews: Model<Review>,
    @InjectModel(Hotel.name) private readonly hotels: Model<Hotel>,
    @InjectModel(Room.name) private readonly rooms: Model<Room>,
    @InjectModel(RoomNight.name) private readonly nights: Model<RoomNight>,
    @InjectConnection() private readonly conn: Connection,
    private readonly config: ConfigService,
    private readonly notifications: NotificationsService,
    private readonly payments: PaymentsService,
  ) {}

  // ======================= reservation hold (HTL-16, HTL-18) =======================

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

  /** GEN-11 / HTL-23: CONFIRMED -> COMPLETED once the check-out date has passed. */
  @Cron(CronExpression.EVERY_10_MINUTES)
  async completePastStays() {
    const r = await this.bookings.updateMany(
      { status: BookingStatus.CONFIRMED, checkOut: { $lte: new Date() } },
      { status: BookingStatus.COMPLETED },
    );
    if (r.modifiedCount) this.logger.log(`${r.modifiedCount} hotel reservation(s) completed`);
  }

  // ======================= reading (HTL-20) =======================

  /** HTL-20: grouped Upcoming / Past / Cancelled. A stay counts as "upcoming" until its check-out day has passed. */
  async listMine(user: AuthUser, q: MyHotelBookingsQueryDto) {
    const now = new Date();
    const filter: FilterQuery<HotelBooking> = { userId: new Types.ObjectId(user.id) };
    if (q.group === BookingGroup.UPCOMING) {
      Object.assign(filter, { status: { $in: [BookingStatus.CONFIRMED, BookingStatus.PENDING_PAYMENT] }, checkOut: { $gt: now } });
    }
    if (q.group === BookingGroup.PAST) {
      Object.assign(filter, { $or: [{ status: BookingStatus.COMPLETED }, { status: BookingStatus.CONFIRMED, checkOut: { $lte: now } }] });
    }
    if (q.group === BookingGroup.CANCELLED) filter.status = BookingStatus.CANCELLED;

    const page = q.page ?? 1;
    const limit = q.limit ?? 10;
    const sortBy = q.sortBy ?? 'createdAt';
    const dir = (q.order ?? 'desc') === 'asc' ? 1 : -1;
    const [items, total] = await Promise.all([
      this.bookings
        .find(filter, 'reference hotelId hotelName rooms checkIn checkOut nights totalPrice currency status holdExpiresAt createdAt')
        .sort({ [sortBy]: dir, _id: -1 })
        .skip((page - 1) * limit)
        .limit(limit)
        .lean(),
      this.bookings.countDocuments(filter),
    ]);
    return { items, page, limit, total, totalPages: Math.ceil(total / limit) };
  }

  /** HTL-20: full details, owner only. */
  async getOne(user: AuthUser, id: string) {
    const b = await this.bookings.findById(id).lean();
    if (!b) throw new NotFoundException('Reservation not found');
    assertOwner(user, b.userId, false);
    // HTL-23: the frontend shows "rate your stay" or the user's own review
    const review = await this.reviews.findOne({ bookingId: b._id }, 'rating text hidden createdAt updatedAt').lean();
    const stayOver = b.status === BookingStatus.COMPLETED || (b.status === BookingStatus.CONFIRMED && b.checkOut <= new Date());
    return {
      ...b,
      canCancel: b.status === BookingStatus.CONFIRMED && b.checkIn > new Date(),
      canReview: stayOver && !review,
      review: review ?? null,
    };
  }

  // ======================= cancellation (HTL-21) =======================

  /** Refund % from the hotel's tiers as they were when the user booked (PAY-02 snapshot). */
  private refundTerms(b: Pick<HotelBooking, 'policySnapshot' | 'checkIn' | 'totalPrice'>) {
    const raw = (b.policySnapshot?.cancellationTiers as Tier[] | undefined) ?? [];
    const tiers = raw.map((t) => ({ minDaysBefore: t.minDaysBefore, refundPercent: t.refundPercent }));
    const days = daysUntil(b.checkIn);
    const { percent, tier } = refundPercentFor(tiers, days);
    return { percent, amount: money((b.totalPrice * percent) / 100), daysRemaining: days, tierApplied: tier ?? null, tiers };
  }

  private async ownConfirmedUpcoming(user: AuthUser, id: string): Promise<HotelBookingDocument> {
    const b = await this.bookings.findById(id);
    if (!b) throw new NotFoundException('Reservation not found');
    assertOwner(user, b.userId, false);
    if (b.status !== BookingStatus.CONFIRMED) throw new ConflictException('Only confirmed reservations can be cancelled');
    if (b.checkIn <= new Date()) throw new ConflictException('Cancellation is only possible before the check-in date');
    return b;
  }

  /** HTL-21: show the refund before the user confirms. */
  async cancellationPreview(user: AuthUser, id: string) {
    const b = await this.ownConfirmedUpcoming(user, id);
    const t = this.refundTerms(b);
    return {
      reference: b.reference,
      totalPaid: b.totalPrice,
      currency: b.currency,
      refundPercent: t.percent,
      refundAmount: t.amount,
      daysBeforeCheckIn: t.daysRemaining,
      tierApplied: t.tierApplied,
    };
  }

  /**
   * HTL-21: cancel the WHOLE reservation. The status change is atomic (CONFIRMED -> CANCELLED), so a double
   * click can never refund twice. All its nights are released, then the refund is created (PAY-03).
   */
  async cancel(user: AuthUser, id: string) {
    const b = await this.ownConfirmedUpcoming(user, id);
    const t = this.refundTerms(b);
    const cancelled = await this.bookings.findOneAndUpdate(
      { _id: b._id, userId: b.userId, status: BookingStatus.CONFIRMED, checkIn: { $gt: new Date() } },
      { status: BookingStatus.CANCELLED, cancelledAt: new Date() },
      { new: true },
    );
    if (!cancelled) throw new ConflictException('The reservation was already cancelled or can no longer be cancelled');

    await this.nights.deleteMany({ bookingId: cancelled._id, kind: 'BOOKED' }); // all rooms are free again
    const refund = await this.payments.refund({
      bookingType: 'hotel',
      bookingId: cancelled._id,
      percent: t.percent,
      reason: 'USER_CANCELLATION',
      policyApplied: { daysBeforeCheckIn: t.daysRemaining, tierApplied: t.tierApplied, tiers: t.tiers },
    });
    if (refund) {
      cancelled.refundId = refund._id;
      await cancelled.save();
    }
    await this.notifications.notify(cancelled.userId, {
      type: 'BOOKING_CANCELLED',
      title: `Reservation ${cancelled.reference} cancelled`,
      message: refund
        ? `Refund: ${refund.amount} ${cancelled.currency} (${t.percent}%) - ${refund.status.toLowerCase()}`
        : 'No refund applies under the hotel policy.',
      link: `/bookings/hotels/${cancelled.id}`,
    });
    return { booking: cancelled, refund };
  }
}