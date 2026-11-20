import { BadRequestException, Injectable, NotFoundException } from '@nestjs/common';
import { InjectModel } from '@nestjs/mongoose';
import { FilterQuery, Model, Types } from 'mongoose';
import { Hotel, Room, RoomNight } from './schemas/hotel.schemas';
import { CreateHotelDto, HotelPoliciesDto, UpdateHotelDto } from './hotels.dto';
import { HotelSearchDto, HotelSortBy, OptionalStayQueryDto, StayQueryDto } from './search.dto';
import { bad, ParsedStay, parseDay, parseStay, round2 } from './stay';
import { HotelBooking } from '../hotel-bookings/schemas/hotel-booking.schemas';
import { ReservationsQueryDto } from '../hotel-bookings/hotel-bookings.dto';
import { AuthUser } from '../common/decorators';
import { Role } from '../common/enums';
import { assertOwnsProvider } from '../common/guards/roles.guard';
import { AuditService } from '../audit/audit.module';
import { ReferenceService } from '../reference/reference.module';
import { deleteImage, MAX_IMAGES_PER_ITEM, saveImage } from '../common/uploads';

type SearchItem = {
  hotelId: Types.ObjectId;
  name: string;
  cityName: string;
  countryCode: string;
  starRating?: number;
  averageRating: number;
  ratingCount: number;
  image?: string;
  amenities: string[];
  startingPricePerNight: number;
  nights: number;
  startingStayTotal: number;
  freeRooms: number;
};

@Injectable()
export class HotelsService {
  constructor(
    @InjectModel(Hotel.name) private readonly hotels: Model<Hotel>,
    @InjectModel(Room.name) private readonly rooms: Model<Room>,
    @InjectModel(RoomNight.name) private readonly nights: Model<RoomNight>,
    @InjectModel(HotelBooking.name) private readonly bookings: Model<HotelBooking>,
    private readonly reference: ReferenceService,
    private readonly audit: AuditService,
  ) {}

  // ======================= profile, photos, policies (HTL-01, 02, 09, 10) =======================

  /** Checks the city exists and returns the denormalised place fields stored on the hotel. */
  private async resolvePlace(cityId: string) {
    const city = await this.reference.findCity(cityId);
    if (!city) {
      throw new BadRequestException({ message: 'Validation failed', details: ['cityId: unknown city'] });
    }
    return { cityId, cityName: city.name, countryCode: city.countryCode };
  }

  private async updateOwned(user: AuthUser, id: string, update: Record<string, unknown>) {
    assertOwnsProvider(user, id);
    const hotel = await this.hotels.findByIdAndUpdate(id, update, { new: true, runValidators: true });
    if (!hotel) throw new NotFoundException('Hotel not found');
    return hotel;
  }

  /** HTL-01 (admin) */
  async create(admin: AuthUser, dto: CreateHotelDto) {
    const place = await this.resolvePlace(dto.cityId);
    const hotel = await this.hotels.create({ ...dto, ...place });
    await this.audit.log({ actor: admin, action: 'HOTEL_CREATED', targetType: 'hotel', targetId: hotel._id });
    return hotel;
  }

  /** HTL-02: deactivated hotels are hidden from the public, visible to admins and their own moderator. */
  async get(id: string, viewer?: AuthUser, stay?: OptionalStayQueryDto) {
    const hotel = await this.hotels.findById(id).lean();
    const privileged = viewer && (viewer.role === Role.ADMIN || viewer.providerId === id);
    if (!hotel || (!hotel.isActive && !privileged)) throw new NotFoundException('Hotel not found');
    if (!privileged) delete (hotel as { moderatorId?: unknown }).moderatorId;

    if (!stay || (!stay.checkIn && !stay.checkOut)) return hotel;
    if (!stay.checkIn || !stay.checkOut) bad(['Send both checkIn and checkOut, or neither']);
    if (!hotel.isActive) return hotel;
    const parsed = parseStay(stay.checkIn!, stay.checkOut!);
    return { ...hotel, availableRooms: await this.roomsForStay(hotel._id, parsed) };
  }

  /** HTL-01 (moderator: own hotel) */
  async update(user: AuthUser, id: string, dto: UpdateHotelDto) {
    assertOwnsProvider(user, id);
    const set: Record<string, unknown> = { ...dto };
    if (dto.cityId) Object.assign(set, await this.resolvePlace(dto.cityId));
    return this.updateOwned(user, id, { $set: set });
  }

  /** HTL-09 + HTL-10 */
  async setPolicies(user: AuthUser, id: string, dto: HotelPoliciesDto) {
    assertOwnsProvider(user, id);
    if (!dto.checkInTime && !dto.checkOutTime && !dto.tiers) {
      throw new BadRequestException({
        message: 'Validation failed',
        details: ['Send at least one of: checkInTime, checkOutTime, tiers'],
      });
    }
    const set: Record<string, unknown> = {};
    if (dto.checkInTime) set.checkInTime = dto.checkInTime;
    if (dto.checkOutTime) set.checkOutTime = dto.checkOutTime;
    if (dto.tiers) {
      const days = dto.tiers.map((t) => t.minDaysBefore);
      if (new Set(days).size !== days.length) {
        throw new BadRequestException({ message: 'Validation failed', details: ['Each days-before threshold must be unique'] });
      }
      set.cancellationTiers = [...dto.tiers].sort((a, b) => b.minDaysBefore - a.minDaysBefore);
    }
    return this.updateOwned(user, id, { $set: set, $inc: { policyVersion: 1 } });
  }

  /** HTL-01 + GEN-08: max 5 images per hotel. */
  async addImage(user: AuthUser, id: string, file?: Express.Multer.File) {
    assertOwnsProvider(user, id);
    if (!(await this.hotels.exists({ _id: id }))) throw new NotFoundException('Hotel not found');
    const url = saveImage(file, 'hotels'); // validates type and size
    // The "images.4 does not exist" condition makes the limit check and the push one atomic step.
    const filter = { _id: id, [`images.${MAX_IMAGES_PER_ITEM - 1}`]: { $exists: false } } as FilterQuery<Hotel>;
    const hotel = await this.hotels.findOneAndUpdate(filter, { $push: { images: { url } } }, { new: true });
    if (!hotel) {
      deleteImage(url);
      throw new BadRequestException(`A hotel can have at most ${MAX_IMAGES_PER_ITEM} images`);
    }
    return hotel;
  }

  async removeImage(user: AuthUser, id: string, imageId: string) {
    assertOwnsProvider(user, id);
    const hotel = await this.hotels.findById(id);
    if (!hotel) throw new NotFoundException('Hotel not found');
    const image = hotel.images.find((i) => String(i._id) === imageId);
    if (!image) throw new NotFoundException('Image not found');
    const updated = await this.hotels.findByIdAndUpdate(id, { $pull: { images: { _id: imageId } } }, { new: true });
    deleteImage(image.url);
    return updated;
  }

  // ======================= search and free rooms (HTL-11, 12, 15) =======================

  /**
   * Active rooms that are free on EVERY night of the stay, grouped by hotel id.
   * Free on night D = D is inside one of the room's availability ranges AND no RoomNight exists for (room, D).
   * An expired hold no longer blocks the room (the expiry job deletes it later).
   */
  async freeRoomsByHotel(hotelIds: Types.ObjectId[], stay: ParsedStay) {
    const candidates = await this.rooms
      .find({
        hotelId: { $in: hotelIds },
        isActive: true,
        availability: { $elemMatch: { from: { $lte: stay.lastNight }, to: { $gte: stay.checkIn } } },
      })
      .lean();
    // adjacent ranges can together cover the stay, so every night is checked one by one
    const covered = candidates.filter((room) =>
      stay.dates.every((d) => room.availability.some((a) => a.from <= d && a.to >= d)),
    );
    const byHotel = new Map<string, typeof covered>();
    if (!covered.length) return byHotel;

    const busy = await this.nights
      .find(
        {
          roomId: { $in: covered.map((r) => r._id) },
          date: { $gte: stay.checkIn, $lte: stay.lastNight },
          $or: [{ kind: { $ne: 'HELD' } }, { expiresAt: { $gt: new Date() } }],
        },
        'roomId',
      )
      .lean();
    const busyIds = new Set(busy.map((n) => String(n.roomId)));

    for (const room of covered) {
      if (busyIds.has(String(room._id))) continue;
      const key = String(room.hotelId);
      let list = byHotel.get(key);
      if (!list) {
        list = [];
        byHotel.set(key, list);
      }
      list.push(room);
    }
    return byHotel;
  }

  /** HTL-15: free rooms of one hotel with price per night and total for the stay. */
  private async roomsForStay(hotelId: Types.ObjectId, stay: ParsedStay) {
    const list = (await this.freeRoomsByHotel([hotelId], stay)).get(String(hotelId)) ?? [];
    return [...list]
      .sort((a, b) => a.pricePerNight - b.pricePerNight)
      .map((r) => ({
        roomId: r._id,
        roomNumber: r.roomNumber,
        roomType: r.roomType,
        beds: r.beds,
        maxOccupancy: r.maxOccupancy,
        pricePerNight: r.pricePerNight,
        totalPrice: round2(r.pricePerNight * stay.nights),
      }));
  }

  /** HTL-15 */
  async availableRooms(id: string, q: StayQueryDto) {
    const hotel = await this.hotels.findOne({ _id: id, isActive: true }, '_id name').lean();
    if (!hotel) throw new NotFoundException('Hotel not found');
    const stay = parseStay(q.checkIn, q.checkOut);
    return {
      hotelId: hotel._id,
      checkIn: q.checkIn,
      checkOut: q.checkOut,
      nights: stay.nights,
      rooms: await this.roomsForStay(hotel._id, stay),
    };
  }

  /**
   * HTL-11 + HTL-12 (also used by ITN-25).
   * A hotel is listed if it is active, has at least `rooms` free rooms for the whole stay and the
   * `rooms` biggest of them together hold the guests. Its price is its cheapest free room.
   */
  async search(q: HotelSearchDto) {
    if (!q.cityId && !q.countryCode) bad(['Send cityId or countryCode']);
    if (q.minPrice !== undefined && q.maxPrice !== undefined && q.minPrice > q.maxPrice) {
      bad(['minPrice cannot be greater than maxPrice']);
    }
    const stay = parseStay(q.checkIn, q.checkOut);
    const wanted = q.rooms ?? 1;

    const filter: FilterQuery<Hotel> = { isActive: true };
    if (q.cityId) filter.cityId = q.cityId;
    if (q.countryCode) filter.countryCode = q.countryCode;
    if (q.minRating !== undefined) {
      filter.ratingCount = { $gt: 0 }; // unrated hotels are excluded when a rating filter is set
      filter.averageRating = { $gte: q.minRating };
    }
    const hotels = await this.hotels.find(filter).lean();
    const free = await this.freeRoomsByHotel(hotels.map((h) => h._id), stay);

    const items: SearchItem[] = [];
    for (const h of hotels) {
      const list = free.get(String(h._id)) ?? [];
      if (list.length < wanted) continue;
      const capacity = [...list]
        .sort((a, b) => b.maxOccupancy - a.maxOccupancy)
        .slice(0, wanted)
        .reduce((sum, r) => sum + r.maxOccupancy, 0);
      if (capacity < q.guests) continue;

      const price = Math.min(...list.map((r) => r.pricePerNight));
      if (q.minPrice !== undefined && price < q.minPrice) continue;
      if (q.maxPrice !== undefined && price > q.maxPrice) continue;

      items.push({
        hotelId: h._id,
        name: h.name,
        cityName: h.cityName,
        countryCode: h.countryCode,
        starRating: h.starRating,
        averageRating: h.averageRating,
        ratingCount: h.ratingCount,
        image: h.images?.[0]?.url,
        amenities: h.amenities,
        startingPricePerNight: price,
        nights: stay.nights,
        startingStayTotal: round2(price * stay.nights),
        freeRooms: list.length,
      });
    }

    const sortBy = q.sortBy ?? HotelSortBy.PRICE;
    const dir = (q.order ?? (sortBy === HotelSortBy.RATING ? 'desc' : 'asc')) === 'desc' ? -1 : 1;
    items.sort((a, b) => {
      const diff = sortBy === HotelSortBy.RATING ? a.averageRating - b.averageRating : a.startingPricePerNight - b.startingPricePerNight;
      return diff !== 0 ? diff * dir : a.name.localeCompare(b.name);
    });

    const page = q.page ?? 1;
    const limit = q.limit ?? 10;
    return {
      items: items.slice((page - 1) * limit, page * limit),
      page,
      limit,
      total: items.length,
      totalPages: Math.ceil(items.length / limit),
    };
  }

  // ======================= moderator's reservation list (HTL-22) =======================

  /** HTL-22: reservations of ONE hotel (moderator of that hotel, or admin). */
  async reservations(user: AuthUser, hotelId: string, q: ReservationsQueryDto) {
    assertOwnsProvider(user, hotelId);
    if (!(await this.hotels.exists({ _id: hotelId }))) throw new NotFoundException('Hotel not found');

    const filter: FilterQuery<HotelBooking> = { hotelId: new Types.ObjectId(hotelId) };
    if (q.status) filter.status = q.status;
    if (q.from || q.to) {
      const range: Record<string, Date> = {};
      if (q.from) range.$gte = parseDay(q.from, 'from');
      if (q.to) range.$lte = parseDay(q.to, 'to');
      if (range.$gte && range.$lte && range.$gte > range.$lte) bad(['from cannot be after to']);
      filter.checkIn = range;
    }

    const page = q.page ?? 1;
    const limit = q.limit ?? 10;
    const [rows, total] = await Promise.all([
      this.bookings
        .find(filter, 'userId reference rooms checkIn checkOut nights status totalPrice currency createdAt')
        .populate('userId', 'name firstName lastName email') // only these fields, never the password
        .sort({ checkIn: -1, _id: -1 })
        .skip((page - 1) * limit)
        .limit(limit)
        .lean(),
      this.bookings.countDocuments(filter),
    ]);

    const items = rows.map((b) => {
      const u = b.userId as unknown as { _id: Types.ObjectId; name?: string; firstName?: string; lastName?: string; email?: string } | null;
      return {
        bookingId: b._id,
        reference: b.reference,
        guest: u && {
          id: u._id,
          name: u.name ?? [u.firstName, u.lastName].filter(Boolean).join(' '),
          email: u.email,
        },
        rooms: b.rooms.map((r) => ({ roomNumber: r.roomNumber, roomType: r.roomType, adults: r.adults, children: r.childAges?.length ?? 0 })),
        checkIn: b.checkIn,
        checkOut: b.checkOut,
        nights: b.nights,
        status: b.status,
        totalPrice: b.totalPrice,
        currency: b.currency,
        createdAt: (b as unknown as { createdAt?: Date }).createdAt,
      };
    });
    return { items, page, limit, total, totalPages: Math.ceil(total / limit) };
  }
}