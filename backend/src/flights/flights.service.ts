import { BadRequestException, ConflictException, Injectable, Logger, NotFoundException } from '@nestjs/common';
import { InjectModel } from '@nestjs/mongoose';
import { Cron, CronExpression } from '@nestjs/schedule';
import { Model, PipelineStage, Types } from 'mongoose';
import { Flight } from './schemas/flight.schema';
import { Airline } from '../airlines/schemas/airline.schema';
import { CabinDto, CreateFlightDto, FlightSearchDto } from './flights.dto';
import { AuthUser } from '../common/decorators';
import { FlightStatus, Role } from '../common/enums';
import { assertOwnsProvider } from '../common/guards/roles.guard';
import { ReferenceService } from '../reference/reference.module';
import { AirlinesService } from '../airlines/airlines.module';
import { localDate, localToUtc, utcToLocalIso } from '../common/utils/timezone';
import { todo } from '../common/utils/todo';
import { FlightBookingsService } from '../flight-bookings/flight-bookings.service';
import { AuditService } from '../audit/audit.module';

@Injectable()
export class FlightsService {
  private readonly logger = new Logger(FlightsService.name);

  constructor(
    @InjectModel(Flight.name) private readonly flights: Model<Flight>,
    private readonly ref: ReferenceService,
    private readonly airlines: AirlinesService,
    private readonly bookingsService: FlightBookingsService,
    private readonly audit: AuditService,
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

  // ---------------- TODO ----------------

  /**
   * FLT-05: Scheduled flights only. Times: convert local -> UTC like create(), re-check rules,
   * update departureLocalDate. Airports: only if the flight has NO bookings at all.
   * Notify passengers with CONFIRMED bookings of any time change (NotificationsService.notifyMany).
   */
  async update(user: AuthUser, id: string, _dto: unknown) {
    await this.ownedFlight(user, id);
    return todo('FLT-05');
  }

  /**
   * FLT-04/05: price and seat count. Seats can't go below booked+held (= totalSeats - availableSeats).
   * Do it atomically: findOneAndUpdate({ _id, cabins: { $elemMatch: { _id: cabinId, ... } } }, { $inc: { 'cabins.$.totalSeats': d, 'cabins.$.availableSeats': d } })
   * with a condition that availableSeats + d >= 0. Price change doesn't affect existing bookings (they store snapshots).
   */
  async updateCabin(user: AuthUser, id: string, _cabinId: string, _dto: unknown) {
    await this.ownedFlight(user, id);
    return todo('FLT-04/05');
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

  /** FLT-29: bookings with segments.flightId = id (reference, passenger names, cabin, seats, status), seats remaining per cabin. */
  async bookings(user: AuthUser, id: string) {
    await this.ownedFlight(user, id);
    return todo('FLT-29');
  }

  /** FLT-29: same data as text/csv - use @Header('Content-Type', 'text/csv') and @Header('Content-Disposition', ...). */
  async exportPassengers(user: AuthUser, id: string) {
    await this.ownedFlight(user, id);
    return todo('FLT-29');
  }
}
