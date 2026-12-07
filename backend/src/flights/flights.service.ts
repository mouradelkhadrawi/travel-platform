import { BadRequestException, ConflictException, ForbiddenException, Injectable, Logger, NotFoundException } from '@nestjs/common';
import { InjectModel } from '@nestjs/mongoose';
import { Cron, CronExpression } from '@nestjs/schedule';
import { Model, PipelineStage, Types } from 'mongoose';
import { Flight, FlightDocument } from './schemas/flight.schema';
import { FlightBooking } from '../flight-bookings/schemas/flight-booking.schema';
import { NotificationsService } from '../notifications/notifications.module';
import { Airline } from '../airlines/schemas/airline.schema';
import { CabinDto, CreateFlightDto, FlightBookingsQueryDto, FlightSearchDto, MyFlightsQueryDto, UpdateCabinDto, UpdateFlightDto } from './flights.dto';
import { paginate } from '../common/utils/paginate';
import { AuthUser } from '../common/decorators';
import { BookingStatus, FlightStatus, Role } from '../common/enums';
import { assertOwnsProvider } from '../common/guards/roles.guard';
import { ReferenceService } from '../reference/reference.module';
import { AirlinesService } from '../airlines/airlines.module';
import { localDate, localToUtc, utcToLocalIso } from '../common/utils/timezone';
import { FlightBookingsService } from '../flight-bookings/flight-bookings.service';
import { AuditService } from '../audit/audit.module';

@Injectable()
export class FlightsService {
  private readonly logger = new Logger(FlightsService.name);

  constructor(
    @InjectModel(Flight.name) private readonly flights: Model<Flight>,
    @InjectModel(FlightBooking.name) private readonly bookingModel: Model<FlightBooking>,
    private readonly ref: ReferenceService,
    private readonly airlines: AirlinesService,
    private readonly bookingsService: FlightBookingsService,
    private readonly audit: AuditService,
    private readonly notifications: NotificationsService,
  ) {}

  /** FLT-02: only airports from the predefined list. */
  private async airportOrThrow(code: string, field: string) {
    const a = await this.ref.findAirport(code);
    if (!a) throw new BadRequestException({ message: `Unknown airport ${code.toUpperCase()}`, details: [field] });
    return a;
  }

  private assertUniqueCabins(cabins: { cabinClass: string }[]) {
    const s = cabins.map((c) => c.cabinClass);
    if (new Set(s).size !== s.length) {
      throw new BadRequestException({ message: 'Validation failed', details: ['Each cabin category may be used at most once per flight'] });
    }
  }

  /** FLT-03 */
  async create(user: AuthUser, dto: CreateFlightDto) {
    if (!user.providerId) throw new BadRequestException('Your account is not linked to an airline');
    const airline = await this.airlines.getActiveOrThrow(user.providerId);
    if (dto.originAirport.toUpperCase() === dto.destinationAirport.toUpperCase()) {
      throw new BadRequestException({ message: 'Departure and arrival airports must differ', details: ['destinationAirport'] });
    }
    const [origin, dest] = await Promise.all([
      this.airportOrThrow(dto.originAirport, 'originAirport'),
      this.airportOrThrow(dto.destinationAirport, 'destinationAirport'),
    ]);

    const departureTime = localToUtc(dto.departureLocal, origin.timeZone);
    const arrivalTime = localToUtc(dto.arrivalLocal, dest.timeZone);
    // compared in UTC (FLT-03)
    if (arrivalTime <= departureTime) {
      throw new BadRequestException({ message: 'Arrival must be after departure (compared in UTC)', details: ['arrivalLocal'] });
    }
    if (departureTime <= new Date()) {
      throw new BadRequestException({ message: 'Departure cannot be in the past', details: ['departureLocal'] });
    }
    this.assertUniqueCabins(dto.cabins);

    try {
      return await this.flights.create({
        airlineId: airline._id,
        flightNumber: dto.flightNumber.toUpperCase(),
        originAirport: origin.iataCode,
        destinationAirport: dest.iataCode,
        departureTime,
        arrivalTime,
        durationMinutes: Math.round((arrivalTime.getTime() - departureTime.getTime()) / 60_000),
        departureLocalDate: dto.departureLocal.slice(0, 10),
        cabins: dto.cabins.map((c) => ({ ...c, availableSeats: c.totalSeats })),
        airlineActive: airline.isActive,
      });
    } catch (e) {
      // unique index {airlineId, flightNumber, departureLocalDate}
      if ((e as { code?: number }).code === 11000) {
        throw new ConflictException({ message: `${dto.flightNumber.toUpperCase()} already exists on ${dto.departureLocal.slice(0, 10)}`, details: ['flightNumber'] });
      }
      throw e;
    }
  }

  /** Adds local times so the frontend never does time-zone math (GEN-06). */
  private async withLocalTimes<T extends Pick<Flight, 'originAirport' | 'destinationAirport' | 'departureTime' | 'arrivalTime'>>(f: T) {
    const [o, d] = await Promise.all([this.ref.findAirport(f.originAirport), this.ref.findAirport(f.destinationAirport)]);
    return {
      ...f,
      departureLocal: o ? utcToLocalIso(f.departureTime, o.timeZone) : undefined,
      arrivalLocal: d ? utcToLocalIso(f.arrivalTime, d.timeZone) : undefined,
      origin: o ? { iataCode: o.iataCode, name: o.name, cityName: o.cityName, timeZone: o.timeZone } : undefined,
      destination: d ? { iataCode: d.iataCode, name: d.name, cityName: d.cityName, timeZone: d.timeZone } : undefined,
    };
  }

  /** FLT-17: airline, times, duration, each cabin (price, seats remaining, baggage) and cancellation policy. */
  async get(id: string, viewer?: AuthUser) {
    const f = await this.flights
      .findById(id)
      .populate<{ airlineId: Airline & { _id: Types.ObjectId } }>('airlineId', 'name code logoUrl extraBaggage cancellationTiers isActive')
      .lean();
    const owner = viewer && (viewer.role === Role.ADMIN || viewer.providerId === String(f?.airlineId?._id));
    if (!f || (!owner && (!f.airlineActive || f.status === FlightStatus.CANCELLED))) throw new NotFoundException('Flight not found');
    const { airlineId: airline, ...rest } = f;
    return this.withLocalTimes({ ...rest, airline, cabins: f.cabins.map((c) => ({ ...c, seatsRemaining: c.availableSeats })) });
  }

  /**
   * FLT-11/12/15. One-way returns `outbound`; round trip also returns `inbound` - the user picks
   * one of each and books them together as one booking (FLT-12a).
   * A flight is listed if at least one cabin (of the chosen class, if given) has enough seats
   * for adults + children (infants take no seat) and its fare is within [minPrice, maxPrice].
   */
  async search(q: FlightSearchDto) {
    if (q.minPrice !== undefined && q.maxPrice !== undefined && q.minPrice > q.maxPrice) {
      throw new BadRequestException({ message: 'Minimum price cannot be greater than maximum price', details: ['minPrice'] });
    }
    if (q.infants > q.adults) {
      throw new BadRequestException({ message: 'There cannot be more infants than adults', details: ['infants'] });
    }
    if (q.from.toUpperCase() === q.to.toUpperCase()) {
      throw new BadRequestException({ message: 'Departure and arrival airports must differ', details: ['to'] });
    }
    const outbound = await this.searchLeg(q.from, q.to, q.departDate, q);
    if (!q.returnDate) return { tripType: 'ONE_WAY', outbound };
    if (q.returnDate < q.departDate) {
      throw new BadRequestException({ message: 'Return date must be on or after the departure date', details: ['returnDate'] });
    }
    const inbound = await this.searchLeg(q.to, q.from, q.returnDate, q);
    return { tripType: 'ROUND_TRIP', outbound, inbound };
  }

  private async searchLeg(from: string, to: string, date: string, q: FlightSearchDto) {
    const origin = await this.airportOrThrow(from, 'from');
    await this.airportOrThrow(to, 'to');
    if (date < localDate(new Date(), origin.timeZone)) {
      throw new BadRequestException({ message: 'Date cannot be in the past', details: ['departDate'] });
    }
    const seatsNeeded = q.adults + q.children;

    const cabinConds: unknown[] = [{ $gte: ['$$c.availableSeats', seatsNeeded] }];
    if (q.cabinClass) cabinConds.push({ $eq: ['$$c.cabinClass', q.cabinClass] });
    if (q.minPrice !== undefined) cabinConds.push({ $gte: ['$$c.price', q.minPrice] });
    if (q.maxPrice !== undefined) cabinConds.push({ $lte: ['$$c.price', q.maxPrice] });

    const sortField = q.sortBy ?? 'price';
    const pipeline: PipelineStage[] = [
      {
        $match: {
          originAirport: from.toUpperCase(),
          destinationAirport: to.toUpperCase(),
          departureLocalDate: date,
          status: FlightStatus.SCHEDULED, // FLT-30: only Scheduled flights are searchable
          airlineActive: true, // ACC-15
          departureTime: { $gt: new Date() }, // today's flights that already left
        },
      },
      { $addFields: { cabins: { $filter: { input: '$cabins', as: 'c', cond: { $and: cabinConds } } } } },
      { $match: { 'cabins.0': { $exists: true } } },
      { $addFields: { price: { $min: '$cabins.price' } } }, // cheapest qualifying cabin, used for sorting
      { $sort: { [sortField]: q.order === 'asc' ? 1 : -1, _id: 1 } },
      {
        $facet: {
          items: [
            { $skip: (q.page - 1) * q.limit },
            { $limit: q.limit },
            { $lookup: { from: 'airlines', localField: 'airlineId', foreignField: '_id', as: 'airline', pipeline: [{ $project: { name: 1, code: 1, logoUrl: 1 } }] } },
            { $unwind: '$airline' },
          ],
          total: [{ $count: 'n' }],
        },
      },
    ];
    const [res] = await this.flights.aggregate(pipeline);
    const total: number = res.total[0]?.n ?? 0;
    const items = await Promise.all(
      res.items.map((f: Flight & { price: number }) =>
        this.withLocalTimes({
          ...f,
          // price for the whole party per cabin: adults & children full fare, infants 10% (FLT-12b)
          cabins: f.cabins.map((c) => ({
            ...c,
            seatsRemaining: c.availableSeats,
            partyTotal: Math.round(c.price * (seatsNeeded + 0.1 * q.infants) * 100) / 100,
          })),
        }),
      ),
    );
    return {
      items,
      page: q.page,
      limit: q.limit,
      total,
      totalPages: Math.ceil(total / q.limit),
      message: total === 0 ? 'No flights found' : undefined,
    };
  }

  /** FLT-02/03: the moderator's own airline's flights (all statuses), soonest departure first, local times added. */
  async mine(user: AuthUser, q: MyFlightsQueryDto) {
    if (!user.providerId) throw new ForbiddenException('Your account is not linked to an airline');
    const filter: Record<string, unknown> = { airlineId: new Types.ObjectId(user.providerId) };
    if (q.status) filter.status = q.status;
    const page = await paginate(this.flights, filter, { ...q, order: q.sortBy ? q.order : 'asc' }, ['departureTime', 'createdAt', 'flightNumber']);
    return { ...page, items: await Promise.all(page.items.map((f) => this.withLocalTimes(f))) };
  }

  private async ownedFlight(user: AuthUser, id: string) {
    const f = await this.flights.findById(id);
    if (!f) throw new NotFoundException('Flight not found');
    assertOwnsProvider(user, String(f.airlineId));
    return f;
  }

  /** FLT-04: add a cabin category to an existing flight. */
  async addCabin(user: AuthUser, id: string, dto: CabinDto) {
    const f = await this.ownedFlight(user, id);
    if (f.status !== FlightStatus.SCHEDULED) throw new BadRequestException('Only Scheduled flights can be edited');
    this.assertUniqueCabins([...f.cabins, dto]);
    f.cabins.push({ ...dto, availableSeats: dto.totalSeats } as never);
    return f.save();
  }

  /** FLT-30: a flight becomes DEPARTED once its departure time has passed. */
  @Cron(CronExpression.EVERY_MINUTE)
  async markDeparted() {
    const r = await this.flights.updateMany(
      { status: FlightStatus.SCHEDULED, departureTime: { $lte: new Date() } },
      { status: FlightStatus.DEPARTED },
    );
    if (r.modifiedCount) this.logger.log(`${r.modifiedCount} flight(s) marked DEPARTED`);
  }

  // ---------------- FLT-05: edit a Scheduled flight ----------------

  private assertScheduled(f: FlightDocument) {
    if (f.status !== FlightStatus.SCHEDULED) throw new ConflictException('Only Scheduled flights can be edited');
  }

  /**
   * FLT-05: times (local, converted to UTC again) and - only while there are no bookings - airports.
   * Booking snapshots get the new times so "upcoming", refunds and e-tickets stay correct;
   * prices in bookings are NOT touched. Confirmed passengers are notified of any time change.
   */
  async update(user: AuthUser, id: string, dto: UpdateFlightDto) {
    const f = await this.ownedFlight(user, id);
    this.assertScheduled(f);
    if (!Object.values(dto).some((v) => v !== undefined)) throw new BadRequestException('Nothing to update');

    const airportsChanged =
      (dto.originAirport && dto.originAirport.toUpperCase() !== f.originAirport) ||
      (dto.destinationAirport && dto.destinationAirport.toUpperCase() !== f.destinationAirport);
    if (airportsChanged) {
      // any booking that ever held seats counts; expired holds never became bookings
      const hasBookings = await this.bookingModel.exists({ 'segments.flightId': f._id, status: { $ne: BookingStatus.EXPIRED } });
      if (hasBookings) throw new ConflictException({ message: 'Airports cannot be changed once the flight has bookings', details: ['originAirport', 'destinationAirport'] });
    }

    const origin = await this.airportOrThrow(dto.originAirport ?? f.originAirport, 'originAirport');
    const dest = await this.airportOrThrow(dto.destinationAirport ?? f.destinationAirport, 'destinationAirport');
    if (origin.iataCode === dest.iataCode) throw new BadRequestException({ message: 'Departure and arrival airports must differ', details: ['destinationAirport'] });

    const departureTime = dto.departureLocal ? localToUtc(dto.departureLocal, origin.timeZone) : f.departureTime;
    const arrivalTime = dto.arrivalLocal ? localToUtc(dto.arrivalLocal, dest.timeZone) : f.arrivalTime;
    if (arrivalTime <= departureTime) throw new BadRequestException({ message: 'Arrival must be after departure (compared in UTC)', details: ['arrivalLocal'] });
    if (departureTime <= new Date()) throw new BadRequestException({ message: 'Departure cannot be in the past', details: ['departureLocal'] });
    const timesChanged = departureTime.getTime() !== f.departureTime.getTime() || arrivalTime.getTime() !== f.arrivalTime.getTime();

    f.originAirport = origin.iataCode;
    f.destinationAirport = dest.iataCode;
    f.departureTime = departureTime;
    f.arrivalTime = arrivalTime;
    f.durationMinutes = Math.round((arrivalTime.getTime() - departureTime.getTime()) / 60_000);
    f.departureLocalDate = localDate(departureTime, origin.timeZone);
    try {
      await f.save();
    } catch (e) {
      if ((e as { code?: number }).code === 11000) throw new ConflictException({ message: `${f.flightNumber} already exists on ${f.departureLocalDate}`, details: ['departureLocal'] });
      throw e;
    }

    if (timesChanged) {
      await this.bookingModel.updateMany(
        { 'segments.flightId': f._id },
        { $set: { 'segments.$[s].departureTime': departureTime, 'segments.$[s].arrivalTime': arrivalTime } },
        { arrayFilters: [{ 's.flightId': f._id }] },
      );
      const userIds = await this.bookingModel.distinct('userId', { 'segments.flightId': f._id, status: BookingStatus.CONFIRMED });
      await this.notifications.notifyMany(userIds, {
        type: 'FLIGHT_SCHEDULE_CHANGED',
        title: `Schedule change: ${f.flightNumber}`,
        message: `New departure ${utcToLocalIso(departureTime, origin.timeZone)}, arrival ${utcToLocalIso(arrivalTime, dest.timeZone)} (local times).`,
        link: `/flights/${f.id}`,
      });
      await this.audit.log({ actor: user, action: 'FLIGHT_RESCHEDULED', targetType: 'flight', targetId: f._id, details: { notifiedPassengers: userIds.length } });
    }
    return this.get(f.id, user);
  }

  /**
   * FLT-04/05: one atomic update. Reducing seats only succeeds if availableSeats stays >= 0,
   * i.e. never below booked + held - even if a booking happens at the same moment.
   */
  async updateCabin(user: AuthUser, id: string, cabinId: string, dto: UpdateCabinDto) {
    const f = await this.ownedFlight(user, id);
    this.assertScheduled(f);
    const cabin = f.cabins.find((c) => String(c._id) === cabinId);
    if (!cabin) throw new NotFoundException('Cabin not found on this flight');
    if (dto.price === undefined && dto.totalSeats === undefined) throw new BadRequestException('Nothing to update');

    const delta = dto.totalSeats !== undefined ? dto.totalSeats - cabin.totalSeats : 0;
    const update: Record<string, unknown> = {};
    if (dto.price !== undefined) update.$set = { 'cabins.$.price': dto.price };
    if (delta !== 0) update.$inc = { 'cabins.$.totalSeats': delta, 'cabins.$.availableSeats': delta };
    if (!update.$set && !update.$inc) return this.get(id, user);

    const elem: Record<string, unknown> = { _id: cabin._id };
    if (delta < 0) elem.availableSeats = { $gte: -delta };
    const updated = await this.flights.findOneAndUpdate({ _id: f._id, status: FlightStatus.SCHEDULED, cabins: { $elemMatch: elem } }, update, { new: true });
    if (!updated) {
      const fresh = (await this.flights.findById(f._id))!.cabins.find((c) => String(c._id) === cabinId)!;
      const taken = fresh.totalSeats - fresh.availableSeats;
      throw new ConflictException({ message: `Cannot reduce below ${taken} seat(s) already booked or held`, details: ['totalSeats'] });
    }
    return this.get(id, user);
  }

  // ---------------- FLT-29: bookings per flight ----------------

  private async bookingRows(flightId: Types.ObjectId, status?: string) {
    const statuses = status ? [status] : [BookingStatus.CONFIRMED, BookingStatus.COMPLETED, BookingStatus.CANCELLED];
    const bookings = await this.bookingModel
      .find({ 'segments.flightId': flightId, status: { $in: statuses } })
      .sort({ createdAt: 1 })
      .lean();
    return bookings.map((b) => {
      const seg = b.segments.find((s) => String(s.flightId) === String(flightId))!;
      return {
        bookingId: b._id,
        reference: b.reference,
        // a flown trip still counts as Confirmed for the airline (FLT-29 shows Confirmed or Cancelled)
        status: b.status === BookingStatus.CANCELLED ? 'CANCELLED' : 'CONFIRMED',
        cabinClass: seg.cabinClass,
        seats: seg.seats,
        passengers: b.passengers.map((p) => ({ fullName: p.fullName, type: p.type, ticketNumber: p.ticketNumber ?? null, extraBags: p.extraBags })),
      };
    });
  }

  /** FLT-29: bookings (reference, passenger names, cabin, seats, status) + seats remaining per cabin. */
  async bookings(user: AuthUser, id: string, q: FlightBookingsQueryDto) {
    const f = await this.ownedFlight(user, id);
    const rows = await this.bookingRows(f._id, q.status);
    const start = (q.page - 1) * q.limit;
    return {
      flight: { id: f._id, flightNumber: f.flightNumber, status: f.status, departureTime: f.departureTime },
      seatsRemaining: f.cabins.map((c) => ({ cabinClass: c.cabinClass, totalSeats: c.totalSeats, seatsRemaining: c.availableSeats })),
      items: rows.slice(start, start + q.limit),
      page: q.page,
      limit: q.limit,
      total: rows.length,
      totalPages: Math.ceil(rows.length / q.limit),
    };
  }

  /** FLT-29: passenger list as CSV - one line per passenger. */
  async exportPassengers(user: AuthUser, id: string) {
    const f = await this.ownedFlight(user, id);
    const rows = await this.bookingRows(f._id);
    const esc = (v: unknown) => {
      const s = v === null || v === undefined ? '' : String(v);
      // quote + double quotes; prefix formula characters so Excel doesn't execute them (CSV injection)
      const safe = /^[=+\-@]/.test(s) ? `'${s}` : s;
      return `"${safe.replace(/"/g, '""')}"`;
    };
    const lines = [['Reference', 'Status', 'Cabin', 'Passenger', 'Type', 'Ticket number', 'Extra bags'].map(esc).join(',')];
    for (const r of rows) {
      for (const p of r.passengers) lines.push([r.reference, r.status, r.cabinClass, p.fullName, p.type, p.ticketNumber, p.extraBags].map(esc).join(','));
    }
    return { filename: `${f.flightNumber}-${f.departureLocalDate}-passengers.csv`, csv: lines.join('\r\n') + '\r\n' };
  }

  /**
   * FLT-06: SCHEDULED -> CANCELLED (atomic, so it happens once), hidden from search and no longer
   * bookable. Then every booking on it: confirmed -> cancelled + 100% refund, holds -> expired; all notified.
   */
  async cancel(user: AuthUser, id: string) {
    const f = await this.ownedFlight(user, id);
    const cancelled = await this.flights.findOneAndUpdate(
      { _id: f._id, status: FlightStatus.SCHEDULED },
      { status: FlightStatus.CANCELLED, cancelledAt: new Date() },
      { new: true },
    );
    if (!cancelled) throw new ConflictException('Only Scheduled flights can be cancelled');
    const result = await this.bookingsService.cancelAllForFlight(cancelled._id);
    await this.audit.log({ actor: user, action: 'FLIGHT_CANCELLED', targetType: 'flight', targetId: cancelled._id, details: result });
    return { flight: cancelled, ...result };
  }
}
