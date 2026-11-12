import { BadRequestException, ConflictException, ForbiddenException, Injectable, Logger, NotFoundException } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { InjectModel } from '@nestjs/mongoose';
import { Cron, CronExpression } from '@nestjs/schedule';
import { FilterQuery, Model, Types } from 'mongoose';
import { Flight, FlightDocument } from '../flights/schemas/flight.schema';
import { Airline, AirlineDocument } from '../airlines/schemas/airline.schema';
import { FlightBooking } from './schemas/flight-booking.schema';
import { AuthUser } from '../common/decorators';
import { BookingStatus, CabinClass, FlightStatus, PassengerType, Role } from '../common/enums';
import { referenceCode } from '../common/utils/reference-code';
import { ageOn, utcToLocalIso } from '../common/utils/timezone';
import { renderETicket, TicketLeg } from './e-ticket.pdf';
import { ReferenceService } from '../reference/reference.module';
import { daysUntil, money, refundPercentFor, Tier } from '../common/utils/refund';
import { paginate } from '../common/utils/paginate';
import { NotificationsService } from '../notifications/notifications.module';
import { PaymentsService } from '../payments/payments.service';
import { FlightBookingRequestDto, MyFlightBookingsQueryDto, PassengerDto } from './flight-bookings.dto';

const INFANT_FARE_RATIO = 0.1; // FLT-12b

interface Leg {
  flight: FlightDocument;
  airline: AirlineDocument;
  cabinClass: CabinClass;
}

@Injectable()
export class FlightBookingsService {
  private readonly logger = new Logger(FlightBookingsService.name);

  constructor(
    @InjectModel(Flight.name) private readonly flights: Model<Flight>,
    @InjectModel(Airline.name) private readonly airlines: Model<Airline>,
    @InjectModel(FlightBooking.name) private readonly bookings: Model<FlightBooking>,
    private readonly config: ConfigService,
    private readonly notifications: NotificationsService,
    private readonly payments: PaymentsService,
    private readonly ref: ReferenceService,
  ) {}

  private bad(message: string, field?: string): never {
    throw new BadRequestException({ message, details: field ? [field] : undefined });
  }

  // ======================= validation + pricing (FLT-12, FLT-19, FLT-21) =======================

  private async loadLeg(flightId: string, cabinClass: CabinClass, field: string): Promise<Leg> {
    const flight = await this.flights.findById(flightId);
    // FLT-30 + ACC-15: only Scheduled flights of active airlines are bookable
    if (!flight || flight.status !== FlightStatus.SCHEDULED || !flight.airlineActive || flight.departureTime <= new Date()) {
      this.bad('This flight is not available for booking', field);
    }
    if (!flight.cabins.some((c) => c.cabinClass === cabinClass)) this.bad(`This flight has no ${cabinClass} cabin`, field);
    const airline = await this.airlines.findById(flight.airlineId);
    if (!airline?.isActive) this.bad('This airline is not available', field);
    return { flight, airline, cabinClass };
  }

  private validatePassengers(passengers: PassengerDto[], firstDeparture: Date) {
    const adults = passengers.filter((p) => p.type === PassengerType.ADULT).length;
    const infants = passengers.filter((p) => p.type === PassengerType.INFANT).length;
    if (adults < 1) this.bad('Each booking needs at least one adult', 'passengers');
    if (infants > adults) this.bad('There cannot be more infants than adults', 'passengers');

    passengers.forEach((p, i) => {
      const dob = new Date(`${p.dateOfBirth}T00:00:00Z`);
      if (isNaN(dob.getTime()) || dob > new Date()) this.bad('Date of birth is invalid', `passengers.${i}.dateOfBirth`);
      const age = ageOn(dob, firstDeparture); // age on the day of travel
      const expected = age >= 12 ? PassengerType.ADULT : age >= 2 ? PassengerType.CHILD : PassengerType.INFANT;
      if (p.type !== expected) {
        this.bad(`Passenger ${i + 1} is ${age} on the travel date, so must be ${expected} (adult 12+, child 2-11, infant <2)`, `passengers.${i}.type`);
      }
    });
  }

  /** Builds the full price summary. Called once to validate, and again with the RESERVED documents. */
  private price(legs: Leg[], passengers: PassengerDto[]) {
    const seats = passengers.filter((p) => p.type !== PassengerType.INFANT).length; // infants occupy no seat
    const infants = passengers.length - seats;

    const segments = legs.map(({ flight, airline, cabinClass }, li) => {
      const cabin = flight.cabins.find((c) => c.cabinClass === cabinClass)!;
      const maxExtra = airline.extraBaggage?.maxExtraBagsPerPassenger ?? 0;
      let bags = 0;
      passengers.forEach((p, i) => {
        const n = p.extraBags ?? 0;
        if (n > maxExtra) this.bad(`At most ${maxExtra} extra bag(s) per passenger on ${flight.flightNumber}`, `passengers.${i}.extraBags`);
        if ((p.extraBaggageKg ?? 0) > n * cabin.maxKgPerBag) {
          this.bad(`Each extra bag may weigh at most ${cabin.maxKgPerBag} kg`, `passengers.${i}.extraBaggageKg`);
        }
        bags += n;
      });
      const fareTotal = money(cabin.price * seats + cabin.price * INFANT_FARE_RATIO * infants);
      const baggageFee = money(bags * (airline.extraBaggage?.pricePerBag ?? 0)); // charged per flight leg
      return {
        flightId: flight._id,
        airlineId: airline._id,
        cabinId: cabin._id,
        cabinClass,
        flightNumber: flight.flightNumber,
        originAirport: flight.originAirport,
        destinationAirport: flight.destinationAirport,
        departureTime: flight.departureTime,
        arrivalTime: flight.arrivalTime,
        seats,
        farePerSeat: cabin.price,
        fareTotal,
        baggageFee,
        freeBaggage: { bags: cabin.freeBags, maxKgPerBag: cabin.maxKgPerBag },
        policySnapshot: {
          airline: airline.name,
          policyVersion: airline.policyVersion,
          cancellationTiers: airline.cancellationTiers,
          extraBaggage: airline.extraBaggage ?? null,
          freeBaggage: { bags: cabin.freeBags, maxKgPerBag: cabin.maxKgPerBag },
        },
        _legIndex: li,
      };
    });

    const fareTotal = money(segments.reduce((s, x) => s + x.fareTotal, 0));
    const baggageFee = money(segments.reduce((s, x) => s + x.baggageFee, 0));
    return {
      tripType: legs.length === 2 ? 'ROUND_TRIP' : 'ONE_WAY',
      segments: segments.map(({ _legIndex, ...s }) => s),
      passengers: passengers.map((p) => ({
        ...p,
        dateOfBirth: new Date(`${p.dateOfBirth}T00:00:00Z`),
        extraBags: p.extraBags ?? 0,
        extraBaggageKg:
          p.extraBaggageKg ?? (p.extraBags ?? 0) * Math.min(...legs.map((l) => l.flight.cabins.find((c) => c.cabinClass === l.cabinClass)!.maxKgPerBag)),
      })),
      seats,
      fareTotal,
      baggageFee,
      totalPrice: money(fareTotal + baggageFee),
      currency: this.config.get<string>('booking.platformCurrency')!,
    };
  }

  private async prepare(dto: FlightBookingRequestDto) {
    const legs = [await this.loadLeg(dto.outboundFlightId, dto.outboundCabinClass, 'outboundFlightId')];
    if (dto.returnFlightId) {
      if (dto.returnFlightId === dto.outboundFlightId) this.bad('Return flight must be different', 'returnFlightId');
      const ret = await this.loadLeg(dto.returnFlightId, dto.returnCabinClass ?? dto.outboundCabinClass, 'returnFlightId');
      const out = legs[0].flight;
      if (ret.flight.originAirport !== out.destinationAirport || ret.flight.destinationAirport !== out.originAirport) {
        this.bad('Return flight must fly the reverse route', 'returnFlightId');
      }
      if (ret.flight.departureTime <= out.arrivalTime) this.bad('Return flight must depart after the outbound flight arrives', 'returnFlightId');
      legs.push(ret);
    } else if (dto.returnCabinClass) {
      this.bad('returnCabinClass given without returnFlightId', 'returnCabinClass');
    }
    this.validatePassengers(dto.passengers, legs[0].flight.departureTime);
    return legs;
  }

  /** FLT-19/21: validate passengers + baggage and return the booking summary. Reserves NOTHING. */
  async summary(dto: FlightBookingRequestDto) {
    const legs = await this.prepare(dto);
    const quote = this.price(legs, dto.passengers);
    const seatsAvailable = legs.every((l) => l.flight.cabins.find((c) => c.cabinClass === l.cabinClass)!.availableSeats >= quote.seats);
    return { ...quote, seatsAvailable, holdMinutes: this.config.get<number>('booking.holdMinutes') };
  }

  // ======================= hold (FLT-22) =======================

  /**
   * Atomically takes `seats` from one cabin. The filter only matches when enough seats remain
   * and the $inc happens in the SAME single-document operation, so 50 concurrent requests for the
   * last seat -> exactly 1 succeeds. No read-then-write race is possible.
   */
  private reserve(leg: Leg, seats: number) {
    return this.flights.findOneAndUpdate(
      {
        _id: leg.flight._id,
        status: FlightStatus.SCHEDULED,
        airlineActive: true,
        departureTime: { $gt: new Date() },
        cabins: { $elemMatch: { cabinClass: leg.cabinClass, availableSeats: { $gte: seats } } },
      },
      { $inc: { 'cabins.$.availableSeats': -seats } },
      { new: true },
    );
  }

  /** Compensation: give seats back (rollback, expiry, cancellation). */
  release(flightId: Types.ObjectId | string, cabinId: Types.ObjectId | string, seats: number) {
    return this.flights.updateOne({ _id: flightId, 'cabins._id': cabinId }, { $inc: { 'cabins.$.availableSeats': seats } });
  }

  /** FLT-22: "proceed to payment" -> reserve seats + create a PENDING_PAYMENT booking held for 10 minutes. */
  async hold(user: AuthUser, dto: FlightBookingRequestDto) {
    const legs = await this.prepare(dto);
    const seats = dto.passengers.filter((p) => p.type !== PassengerType.INFANT).length;

    const reserved: Leg[] = [];
    try {
      for (const leg of legs) {
        const updated = await this.reserve(leg, seats);
        if (!updated) throw new ConflictException(`Not enough seats left on ${leg.flight.flightNumber} (${leg.cabinClass})`);
        reserved.push({ ...leg, flight: updated }); // price from the reserved doc = price at booking time
      }
      const q = this.price(reserved, dto.passengers);
      const holdMinutes = this.config.get<number>('booking.holdMinutes')!;
      const booking = await this.bookings.create({
        userId: user.id,
        reference: referenceCode('FL'),
        tripType: q.tripType,
        segments: q.segments,
        passengers: q.passengers,
        fareTotal: q.fareTotal,
        baggageFee: q.baggageFee,
        totalPrice: q.totalPrice,
        currency: q.currency,
        status: BookingStatus.PENDING_PAYMENT,
        holdExpiresAt: new Date(Date.now() + holdMinutes * 60_000),
      });
      return booking;
    } catch (e) {
      for (const leg of reserved) {
        const cabin = leg.flight.cabins.find((c) => c.cabinClass === leg.cabinClass)!;
        await this.release(leg.flight._id, cabin._id, seats); // never leak seats
      }
      throw e;
    }
  }

  /**
   * Every minute: PENDING_PAYMENT past its hold -> EXPIRED, seats released (FLT-22, GEN-11).
   * The status condition makes this safe against a payment webhook arriving at the same moment:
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
      for (const s of b.segments) await this.release(s.flightId, s.cabinId, s.seats);
      await this.payments.cancelForExpiredBooking(b.paymentId); // PAY-01: intent can no longer be paid
      await this.notifications.notify(b.userId, {
        type: 'BOOKING_EXPIRED',
        title: `Booking ${b.reference} expired`,
        message: 'Payment was not completed within 10 minutes, so the seats were released.',
        link: `/bookings/flights/${b.id}`,
      });
      n++;
    }
    if (n) this.logger.log(`Expired ${n} flight hold(s)`);
  }

  /** GEN-11: CONFIRMED -> COMPLETED once the last leg has landed. */
  @Cron(CronExpression.EVERY_10_MINUTES)
  async completePastTrips() {
    const r = await this.bookings.updateMany(
      { status: BookingStatus.CONFIRMED, $expr: { $lte: [{ $max: '$segments.arrivalTime' }, '$$NOW'] } },
      { status: BookingStatus.COMPLETED },
    );
    if (r.modifiedCount) this.logger.log(`${r.modifiedCount} flight booking(s) completed`);
  }

  // ======================= reading =======================

  /** FLT-25: grouped Upcoming / Past / Cancelled. */
  listMine(user: AuthUser, q: MyFlightBookingsQueryDto) {
    const now = new Date();
    const filter: FilterQuery<FlightBooking> = { userId: new Types.ObjectId(user.id) };
    if (q.group === 'UPCOMING') Object.assign(filter, { status: { $in: [BookingStatus.CONFIRMED, BookingStatus.PENDING_PAYMENT] }, 'segments.0.departureTime': { $gt: now } });
    if (q.group === 'PAST') Object.assign(filter, { $or: [{ status: BookingStatus.COMPLETED }, { status: BookingStatus.CONFIRMED, 'segments.0.departureTime': { $lte: now } }] });
    if (q.group === 'CANCELLED') filter.status = BookingStatus.CANCELLED;
    return paginate(this.bookings, filter, q, ['createdAt', 'totalPrice']);
  }

  /** ACC-11: owner, admin, or the moderator of an airline in this booking. Others: 404 (don't reveal it exists). */
  async getOne(user: AuthUser, id: string) {
    const b = await this.bookings.findById(id).lean();
    if (!b) throw new NotFoundException('Booking not found');
    const allowed =
      String(b.userId) === user.id ||
      user.role === Role.ADMIN ||
      (user.role === Role.AIRLINE_MODERATOR && b.segments.some((s) => String(s.airlineId) === user.providerId));
    if (!allowed) throw new ForbiddenException('You do not have access to this booking');
    return b;
  }

  // ======================= cancellation (FLT-26, FLT-06) =======================

  /** Refund % from the OUTBOUND leg's tiers as they were when the user booked (FLT-12a, PAY-02 snapshot). */
  private refundTerms(b: FlightBooking) {
    const out = b.segments[0];
    const tiers = ((out.policySnapshot?.cancellationTiers as Tier[]) ?? []).map((t) => ({ minDaysBefore: t.minDaysBefore, refundPercent: t.refundPercent }));
    const days = daysUntil(out.departureTime);
    const { percent, tier } = refundPercentFor(tiers, days);
    return { percent, amount: money((b.totalPrice * percent) / 100), daysRemaining: days, tierApplied: tier ?? null, tiers };
  }

  private async ownConfirmedUpcoming(user: AuthUser, id: string) {
    const b = await this.bookings.findById(id);
    if (!b) throw new NotFoundException('Booking not found');
    if (String(b.userId) !== user.id) throw new ForbiddenException('You do not have access to this booking');
    if (b.status !== BookingStatus.CONFIRMED) throw new ConflictException('Only confirmed bookings can be cancelled');
    if (b.segments[0].departureTime <= new Date()) throw new ConflictException('The flight has already departed');
    return b;
  }

  /** FLT-26: show the refund before the user confirms. */
  async cancellationPreview(user: AuthUser, id: string) {
    const b = await this.ownConfirmedUpcoming(user, id);
    const t = this.refundTerms(b);
    return { reference: b.reference, totalPaid: b.totalPrice, currency: b.currency, refundPercent: t.percent, refundAmount: t.amount, daysBeforeDeparture: t.daysRemaining, tierApplied: t.tierApplied };
  }

  /**
   * FLT-26: cancel own confirmed booking. The status change is atomic (CONFIRMED -> CANCELLED),
   * so a double click can never refund twice. Seats go back to the flights.
   */
  async cancel(user: AuthUser, id: string) {
    const b = await this.ownConfirmedUpcoming(user, id);
    const t = this.refundTerms(b);
    const cancelled = await this.bookings.findOneAndUpdate(
      { _id: b._id, userId: b.userId, status: BookingStatus.CONFIRMED },
      { status: BookingStatus.CANCELLED, cancelledAt: new Date(), cancelledBy: 'USER' },
      { new: true },
    );
    if (!cancelled) throw new ConflictException('Booking was already cancelled');

    for (const s of cancelled.segments) await this.release(s.flightId, s.cabinId, s.seats);
    const refund = await this.payments.refund({
      bookingType: 'flight',
      bookingId: cancelled._id,
      percent: t.percent,
      reason: 'USER_CANCELLATION',
      policyApplied: { daysBeforeDeparture: t.daysRemaining, tierApplied: t.tierApplied, tiers: t.tiers },
    });
    if (refund) {
      cancelled.refundId = refund._id;
      await cancelled.save();
    }
    await this.notifications.notify(cancelled.userId, {
      type: 'BOOKING_CANCELLED',
      title: `Booking ${cancelled.reference} cancelled`,
      message: refund ? `Refund: ${refund.amount} ${cancelled.currency} (${t.percent}%) - ${refund.status.toLowerCase()}` : 'No refund applies under the airline policy.',
      link: `/bookings/flights/${cancelled.id}`,
    });
    return { booking: cancelled, refund };
  }

  /**
   * FLT-06: the airline cancelled a flight. Every confirmed booking on it is cancelled with a 100%
   * refund (PAY-03); unpaid holds expire. Seats on the OTHER leg of a round trip are returned too.
   * Returns how many bookings were affected.
   */
  async cancelAllForFlight(flightId: Types.ObjectId) {
    let confirmed = 0;
    let pending = 0;
    const affected = await this.bookings.find({ 'segments.flightId': flightId, status: { $in: [BookingStatus.CONFIRMED, BookingStatus.PENDING_PAYMENT] } });
    for (const b of affected) {
      const wasConfirmed = b.status === BookingStatus.CONFIRMED;
      const next = wasConfirmed
        ? { status: BookingStatus.CANCELLED, cancelledAt: new Date(), cancelledBy: 'AIRLINE' }
        : { status: BookingStatus.EXPIRED };
      const updated = await this.bookings.findOneAndUpdate({ _id: b._id, status: b.status }, next, { new: true });
      if (!updated) continue; // changed meanwhile (paid / expired) - skip safely
      for (const s of updated.segments) {
        if (String(s.flightId) !== String(flightId)) await this.release(s.flightId, s.cabinId, s.seats);
      }
      if (wasConfirmed) {
        confirmed++;
        const refund = await this.payments.refund({ bookingType: 'flight', bookingId: updated._id, percent: 100, reason: 'PROVIDER_CANCELLATION' });
        if (refund) {
          updated.refundId = refund._id;
          await updated.save();
        }
      } else {
        pending++;
        await this.payments.cancelForExpiredBooking(updated.paymentId);
      }
      await this.notifications.notify(updated.userId, {
        type: 'FLIGHT_CANCELLED',
        title: `Flight cancelled - booking ${updated.reference}`,
        message: wasConfirmed
          ? `The airline cancelled your flight. You will receive a full refund of ${updated.totalPrice} ${updated.currency}.`
          : 'The airline cancelled this flight before your payment was completed.',
        link: `/bookings/flights/${updated.id}`,
      });
    }
    return { cancelledBookings: confirmed, releasedHolds: pending };
  }

  /** FLT-23: downloadable PDF e-ticket - owner only, Confirmed (or Completed) bookings. */
  async eTicket(user: AuthUser, id: string) {
    const b = await this.bookings.findById(id).lean();
    if (!b) throw new NotFoundException('Booking not found');
    if (String(b.userId) !== user.id) throw new ForbiddenException('You do not have access to this booking');
    if (b.status !== BookingStatus.CONFIRMED && b.status !== BookingStatus.COMPLETED) {
      throw new ConflictException('An e-ticket is only available for confirmed bookings');
    }
    const fmt = (iso: string, zone: string) => `${iso.slice(0, 10)} ${iso.slice(11, 16)} (${zone})`;
    const legs: TicketLeg[] = [];
    for (const s of b.segments) {
      const [o, d] = await Promise.all([this.ref.findAirport(s.originAirport), this.ref.findAirport(s.destinationAirport)]);
      const oz = o?.timeZone ?? 'UTC';
      const dz = d?.timeZone ?? 'UTC';
      const fb = s.policySnapshot?.freeBaggage as { bags: number; maxKgPerBag: number } | undefined;
      legs.push({
        flightNumber: s.flightNumber,
        airline: String(s.policySnapshot?.airline ?? ''),
        cabinClass: s.cabinClass,
        from: o ? `${o.iataCode} - ${o.name} (${o.cityName})` : s.originAirport,
        to: d ? `${d.iataCode} - ${d.name} (${d.cityName})` : s.destinationAirport,
        departureLocal: fmt(utcToLocalIso(s.departureTime, oz), oz),
        arrivalLocal: fmt(utcToLocalIso(s.arrivalTime, dz), dz),
        freeBaggage: fb ? `${fb.bags} bag(s) x ${fb.maxKgPerBag} kg` : '-',
      });
    }
    return { filename: `e-ticket-${b.reference}.pdf`, pdf: await renderETicket(b as never, legs) };
  }
}
