import { BadRequestException, ConflictException, Injectable, NotFoundException } from '@nestjs/common';
import { InjectConnection, InjectModel } from '@nestjs/mongoose';
import { Connection, Model, Types } from 'mongoose';
import { Hotel, Room, RoomDocument, RoomNight } from './schemas/hotel.schemas';
import { HotelBooking } from '../hotel-bookings/schemas/hotel-booking.schemas';
import { AddRangeDto, AvailabilityAction, CalendarQueryDto, ChangeAvailabilityDto, CreateRoomDto, UpdateRoomDto } from './rooms.dto';
import { AuthUser } from '../common/decorators';
import { assertOwnsProvider } from '../common/guards/roles.guard';

const DAY_MS = 86_400_000;
type Interval = [Date, Date | null]; // [first night, last night | null = no end]

function bad(details: string[]): never {
  throw new BadRequestException({ message: 'Validation failed', details });
}

/** "2026-12-01" -> UTC midnight Date; rejects impossible dates such as 2026-02-31. */
function parseDay(value: string, field: string): Date {
  const d = new Date(`${value}T00:00:00.000Z`);
  if (Number.isNaN(d.getTime()) || d.toISOString().slice(0, 10) !== value) bad([`${field}: invalid date`]);
  return d;
}

function todayUtc(): Date {
  const n = new Date();
  return new Date(Date.UTC(n.getUTCFullYear(), n.getUTCMonth(), n.getUTCDate()));
}

const addDays = (d: Date, n: number) => new Date(d.getTime() + n * DAY_MS);
const nightsBetween = (from: Date, to: Date) => Math.round((to.getTime() - from.getTime()) / DAY_MS) + 1;
const minDate = (a: Date, b: Date) => (a < b ? a : b);
const maxDate = (a: Date, b: Date) => (a > b ? a : b);

function dayList(from: Date, to: Date): Date[] {
  return Array.from({ length: nightsBetween(from, to) }, (_, i) => addDays(from, i));
}

/** Parses from/to, checks from <= to and an upper limit on the number of nights. */
function parseSpan(from: string, to: string, maxNights: number) {
  const f = parseDay(from, 'from');
  const t = parseDay(to, 'to');
  if (t < f) bad(['to must not be before from']);
  if (nightsBetween(f, t) > maxNights) bad([`The range can cover at most ${maxNights} nights`]);
  return { from: f, to: t };
}

@Injectable()
export class RoomsService {
  constructor(
    @InjectModel(Hotel.name) private readonly hotels: Model<Hotel>,
    @InjectModel(Room.name) private readonly rooms: Model<Room>,
    @InjectModel(RoomNight.name) private readonly nights: Model<RoomNight>,
    @InjectModel(HotelBooking.name) private readonly bookings: Model<HotelBooking>,
    @InjectConnection() private readonly conn: Connection,
  ) {}

  private async hotelOrThrow(user: AuthUser, hotelId: string) {
    assertOwnsProvider(user, hotelId);
    if (!(await this.hotels.exists({ _id: hotelId }))) throw new NotFoundException('Hotel not found');
  }

  private async roomOrThrow(user: AuthUser, hotelId: string, roomId: string): Promise<RoomDocument> {
    await this.hotelOrThrow(user, hotelId);
    const room = await this.rooms.findOne({ _id: roomId, hotelId });
    if (!room) throw new NotFoundException('Room not found in this hotel');
    return room;
  }

  /**
   * Throws 409 if the room has a Confirmed (BOOKED) or Pending Payment (HELD) night inside any interval.
   * An expired hold still counts until the expiry job removes it, so a reservation is never left without nights.
   */
  private async assertNoReservations(roomId: Types.ObjectId, intervals: Interval[], action: string) {
    if (!intervals.length) return;
    const conflicts = await this.nights
      .find({
        roomId,
        kind: { $in: ['BOOKED', 'HELD'] },
        $or: intervals.map(([a, b]) => ({ date: b ? { $gte: a, $lte: b } : { $gte: a } })),
      })
      .limit(50)
      .lean();
    if (!conflicts.length) return;
    const ids = [...new Set(conflicts.map((n) => String(n.bookingId)))];
    const refs = await this.bookings.find({ _id: { $in: ids } }, 'reference').lean();
    throw new ConflictException({
      message: `Cannot ${action}: the room has Confirmed or Pending Payment reservations in that period`,
      details: refs.map((b) => `reservation ${(b as { reference?: string }).reference}`),
    });
  }

  /** HTL-03 */
  async addRoom(user: AuthUser, hotelId: string, dto: CreateRoomDto) {
    await this.hotelOrThrow(user, hotelId);
    try {
      return await this.rooms.create({ ...dto, hotelId: new Types.ObjectId(hotelId) });
    } catch (e) {
      if ((e as { code?: number }).code === 11000) throw new ConflictException('This room number already exists in the hotel');
      throw e;
    }
  }

  /** HTL-05: beds, occupancy, price. Existing reservations keep their own price snapshot. */
  async updateRoom(user: AuthUser, hotelId: string, roomId: string, dto: UpdateRoomDto) {
    await this.hotelOrThrow(user, hotelId);
    if (!Object.keys(dto).length) bad(['Send at least one field to change']);
    const room = await this.rooms.findOneAndUpdate({ _id: roomId, hotelId }, { $set: dto }, { new: true, runValidators: true });
    if (!room) throw new NotFoundException('Room not found in this hotel');
    return room;
  }

  /** HTL-06: only rooms that were never reserved. */
  async removeRoom(user: AuthUser, hotelId: string, roomId: string) {
    await this.hotelOrThrow(user, hotelId);
    const deleted = await this.rooms.findOneAndDelete({ _id: roomId, hotelId, everReserved: { $ne: true } });
    if (!deleted) {
      if (!(await this.rooms.exists({ _id: roomId, hotelId }))) throw new NotFoundException('Room not found in this hotel');
      throw new ConflictException('This room has been reserved before and cannot be deleted. Deactivate it instead.');
    }
    await this.nights.deleteMany({ roomId, kind: 'BLOCKED' });
    return { deleted: true };
  }

  /** HTL-04: the overlap check and the push happen in one atomic update. */
  async addRange(user: AuthUser, hotelId: string, roomId: string, dto: AddRangeDto) {
    await this.roomOrThrow(user, hotelId, roomId);
    const { from, to } = parseSpan(dto.from, dto.to, 730);
    if (from < todayUtc()) bad(['from cannot be in the past']);
    const updated = await this.rooms.findOneAndUpdate(
      { _id: roomId, hotelId, availability: { $not: { $elemMatch: { from: { $lte: to }, to: { $gte: from } } } } },
      { $push: { availability: { from, to } } },
      { new: true },
    );
    if (!updated) throw new ConflictException('This range overlaps an existing availability range of the room');
    return updated;
  }

  /** HTL-05 / HTL-06 */
  async changeAvailability(user: AuthUser, hotelId: string, roomId: string, dto: ChangeAvailabilityDto) {
    const room = await this.roomOrThrow(user, hotelId, roomId);
    switch (dto.action) {
      case AvailabilityAction.UPDATE_RANGE:
        return this.updateRange(room, dto);
      case AvailabilityAction.REMOVE_RANGE:
        return this.removeRange(room, dto);
      case AvailabilityAction.BLOCK:
        return this.block(room, dto);
      case AvailabilityAction.UNBLOCK:
        return this.unblock(room, dto);
      case AvailabilityAction.DEACTIVATE:
        await this.assertNoReservations(room._id, [[todayUtc(), null]], 'deactivate the room');
        return this.rooms.findByIdAndUpdate(room._id, { isActive: false }, { new: true });
      case AvailabilityAction.ACTIVATE:
        return this.rooms.findByIdAndUpdate(room._id, { isActive: true }, { new: true });
    }
  }

  private findRange(room: RoomDocument, rangeId?: string) {
    if (!rangeId) bad(['rangeId is required for this action']);
    const range = room.availability.find((r) => String(r._id) === rangeId);
    if (!range) throw new NotFoundException('Availability range not found');
    return range;
  }

  /** Change the dates of a range. Nights that leave the range must not hold a reservation. */
  private async updateRange(room: RoomDocument, dto: ChangeAvailabilityDto) {
    const range = this.findRange(room, dto.rangeId);
    if (!dto.from || !dto.to) bad(['from and to are required for UPDATE_RANGE']);
    const { from, to } = parseSpan(dto.from!, dto.to!, 730);
    const overlaps = room.availability.some((r) => String(r._id) !== String(range._id) && r.from <= to && r.to >= from);
    if (overlaps) throw new ConflictException('The new dates overlap another availability range of the room');

    const removed: Interval[] = [];
    if (from > range.from) removed.push([range.from, minDate(addDays(from, -1), range.to)]);
    if (to < range.to) removed.push([maxDate(addDays(to, 1), range.from), range.to]);
    await this.assertNoReservations(room._id, removed, 'remove these dates from the availability');

    const updated = await this.rooms.findOneAndUpdate(
      { _id: room._id, availability: { $elemMatch: { _id: range._id, from: range.from, to: range.to } } },
      { $set: { 'availability.$.from': from, 'availability.$.to': to } },
      { new: true },
    );
    if (!updated) throw new ConflictException('The room was changed by another request, please retry');
    return updated;
  }

  private async removeRange(room: RoomDocument, dto: ChangeAvailabilityDto) {
    const range = this.findRange(room, dto.rangeId);
    await this.assertNoReservations(room._id, [[range.from, range.to]], 'remove this availability range');
    return this.rooms.findByIdAndUpdate(room._id, { $pull: { availability: { _id: range._id } } }, { new: true });
  }

  /** HTL-06: block nights. All-or-nothing inside a transaction. Already blocked nights are skipped. */
  private async block(room: RoomDocument, dto: ChangeAvailabilityDto) {
    if (!dto.from || !dto.to) bad(['from and to are required for BLOCK']);
    const { from, to } = parseSpan(dto.from!, dto.to!, 366);
    if (to < todayUtc()) bad(['The range is entirely in the past']);

    const session = await this.conn.startSession();
    try {
      await session.withTransaction(async () => {
        const reserved = await this.nights
          .exists({ roomId: room._id, kind: { $in: ['BOOKED', 'HELD'] }, date: { $gte: from, $lte: to } })
          .session(session);
        if (reserved) throw new ConflictException('Cannot block: the room has Confirmed or Pending Payment reservations in that period');
        const existing = await this.nights
          .find({ roomId: room._id, kind: 'BLOCKED', date: { $gte: from, $lte: to } }, 'date')
          .session(session)
          .lean();
        const have = new Set(existing.map((n) => n.date.getTime()));
        const docs = dayList(from, to)
          .filter((d) => !have.has(d.getTime()))
          .map((date) => ({ roomId: room._id, hotelId: room.hotelId, date, kind: 'BLOCKED' }));
        if (docs.length) await this.nights.insertMany(docs, { session });
      });
    } catch (e) {
      // a reservation took one of the nights at the same moment (unique index) -> same answer as above
      const err = e as { code?: number; hasErrorLabel?: (l: string) => boolean };
      if (err.code === 11000 || err.hasErrorLabel?.('TransientTransactionError')) {
        throw new ConflictException('The room was reserved at the same moment, please retry');
      }
      throw e;
    } finally {
      await session.endSession();
    }
    return { blocked: true, from: dto.from, to: dto.to };
  }

  private async unblock(room: RoomDocument, dto: ChangeAvailabilityDto) {
    if (!dto.from || !dto.to) bad(['from and to are required for UNBLOCK']);
    const { from, to } = parseSpan(dto.from!, dto.to!, 366);
    const r = await this.nights.deleteMany({ roomId: room._id, kind: 'BLOCKED', date: { $gte: from, $lte: to } });
    return { unblocked: r.deletedCount, from: dto.from, to: dto.to };
  }

  /** HTL-03/04: every room of the hotel (active or not) with its availability ranges, for the moderator dashboard. */
  async listRooms(user: AuthUser, hotelId: string) {
    await this.hotelOrThrow(user, hotelId);
    const rooms = await this.rooms.find({ hotelId }).sort({ roomNumber: 1 }).lean();
    return rooms.map((r) => ({
      _id: r._id,
      roomNumber: r.roomNumber,
      roomType: r.roomType,
      beds: r.beds,
      maxOccupancy: r.maxOccupancy,
      pricePerNight: r.pricePerNight,
      isActive: r.isActive,
      everReserved: r.everReserved,
      availability: [...r.availability]
        .sort((a, b) => a.from.getTime() - b.from.getTime())
        .map((a) => ({ _id: a._id, from: a.from.toISOString().slice(0, 10), to: a.to.toISOString().slice(0, 10) })),
    }));
  }

  /** HTL-08: per room, per night: Available / Booked (+ reference) / Blocked. */
  async calendar(user: AuthUser, hotelId: string, q: CalendarQueryDto) {
    await this.hotelOrThrow(user, hotelId);
    const { from, to } = parseSpan(q.from, q.to, 62);
    const [rooms, nights] = await Promise.all([
      this.rooms.find({ hotelId }).sort({ roomNumber: 1 }).lean(),
      this.nights.find({ hotelId, date: { $gte: from, $lte: to } }).lean(),
    ]);
    const bookingIds = [...new Set(nights.filter((n) => n.bookingId).map((n) => String(n.bookingId)))];
    const refs = new Map(
      (await this.bookings.find({ _id: { $in: bookingIds } }, 'reference').lean()).map((b) => [
        String(b._id),
        (b as { reference?: string }).reference,
      ]),
    );
    const byKey = new Map(nights.map((n) => [`${n.roomId}|${n.date.getTime()}`, n]));

    return rooms.map((room) => ({
      roomId: room._id,
      roomNumber: room.roomNumber,
      roomType: room.roomType,
      isActive: room.isActive,
      nights: dayList(from, to).map((d) => {
        const n = byKey.get(`${room._id}|${d.getTime()}`);
        const date = d.toISOString().slice(0, 10);
        if (n?.kind === 'BLOCKED') return { date, status: 'Blocked' };
        if (n) return { date, status: 'Booked', reference: refs.get(String(n.bookingId)), pendingPayment: n.kind === 'HELD' };
        const offered = room.availability.some((r) => r.from <= d && r.to >= d);
        return { date, status: offered ? 'Available' : 'Not offered' };
      }),
    }));
  }
}