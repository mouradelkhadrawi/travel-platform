import { ConflictException, Injectable, NotFoundException } from '@nestjs/common';
import { InjectModel } from '@nestjs/mongoose';
import { FilterQuery, Model, Types } from 'mongoose';
import { HotelBooking, Review } from './schemas/hotel-booking.schemas';
import { CreateReviewDto, ReviewsQueryDto, UpdateReviewDto } from './reviews.dto';
import { Hotel } from '../hotels/schemas/hotel.schemas';
import { bad, round2 } from '../hotels/stay';
import { AuthUser } from '../common/decorators';
import { AccountStatus, BookingStatus, Role } from '../common/enums';
import { assertOwner } from '../common/guards/roles.guard';

const isDuplicateKey = (e: unknown) => (e as { code?: number }).code === 11000;

@Injectable()
export class ReviewsService {
  constructor(
    @InjectModel(Review.name) private readonly reviews: Model<Review>,
    @InjectModel(HotelBooking.name) private readonly bookings: Model<HotelBooking>,
    @InjectModel(Hotel.name) private readonly hotels: Model<Hotel>,
  ) {}

  /**
   * Recalculates Hotel.averageRating and Hotel.ratingCount from the reviews (HTL-23).
   * Hidden reviews (GEN-10) do not count. Exported so the admin moderation code can call it after hiding or deleting.
   */
  async recomputeRating(hotelId: Types.ObjectId | string) {
    const id = new Types.ObjectId(String(hotelId));
    const [agg] = await this.reviews.aggregate<{ avg: number; count: number }>([
      { $match: { hotelId: id, hidden: { $ne: true } } },
      { $group: { _id: null, avg: { $avg: '$rating' }, count: { $sum: 1 } } },
    ]);
    await this.hotels.updateOne({ _id: id }, { averageRating: agg ? round2(agg.avg) : 0, ratingCount: agg?.count ?? 0 });
  }

  /** HTL-23: one rating + optional text per COMPLETED reservation, regardless of the number of rooms. */
  async create(user: AuthUser, bookingId: string, dto: CreateReviewDto) {
    const booking = await this.bookings.findById(bookingId).lean();
    if (!booking) throw new NotFoundException('Reservation not found');
    assertOwner(user, booking.userId, false);

    // GEN-11: a confirmed stay whose check-out has passed counts as completed even if the job has not run yet
    if (booking.status === BookingStatus.CONFIRMED && booking.checkOut <= new Date()) {
      await this.bookings.updateOne(
        { _id: booking._id, status: BookingStatus.CONFIRMED, checkOut: { $lte: new Date() } },
        { status: BookingStatus.COMPLETED },
      );
    }
    const current = await this.bookings.findById(booking._id, 'status').lean();
    if (current?.status !== BookingStatus.COMPLETED) {
      throw new ConflictException('You can review a reservation only after the stay is completed');
    }

    let review;
    try {
      review = await this.reviews.create({
        hotelId: booking.hotelId,
        bookingId: booking._id,
        userId: booking.userId,
        rating: dto.rating,
        text: dto.text || undefined,
      });
    } catch (e) {
      if (isDuplicateKey(e)) throw new ConflictException('This reservation already has a review. Edit it instead.');
      throw e;
    }
    await this.recomputeRating(booking.hotelId);
    return review;
  }

  /** HTL-23: the author edits their own review. */
  async update(user: AuthUser, id: string, dto: UpdateReviewDto) {
    const review = await this.reviews.findById(id);
    if (!review) throw new NotFoundException('Review not found');
    assertOwner(user, review.userId, false);
    if (dto.rating === undefined && dto.text === undefined) bad(['Send at least one of: rating, text']);

    const update: Record<string, Record<string, unknown>> = {};
    if (dto.rating !== undefined) (update.$set ??= {}).rating = dto.rating;
    if (dto.text !== undefined) {
      if (dto.text) (update.$set ??= {}).text = dto.text;
      else update.$unset = { text: 1 }; // empty text removes it
    }
    const updated = await this.reviews.findOneAndUpdate({ _id: review._id, userId: review.userId }, update, {
      new: true,
      runValidators: true,
    });
    if (!updated) throw new NotFoundException('Review not found');
    await this.recomputeRating(review.hotelId);
    return updated;
  }

  /** HTL-23: the author deletes their own review. */
  async remove(user: AuthUser, id: string) {
    const review = await this.reviews.findById(id);
    if (!review) throw new NotFoundException('Review not found');
    assertOwner(user, review.userId, false);
    await this.reviews.deleteOne({ _id: review._id });
    await this.recomputeRating(review.hotelId);
    return { deleted: true };
  }

  /**
   * HTL-24: rating, rating count and reviews, newest first, paginated.
   * Hidden reviews (GEN-10) are visible only to their author and to admins.
   */
  async listForHotel(hotelId: string, q: ReviewsQueryDto, viewer?: AuthUser) {
    const hotel = await this.hotels.findById(hotelId, 'isActive averageRating ratingCount').lean();
    const privileged = viewer && (viewer.role === Role.ADMIN || viewer.providerId === hotelId);
    if (!hotel || (!hotel.isActive && !privileged)) throw new NotFoundException('Hotel not found');

    const filter: FilterQuery<Review> = { hotelId: hotel._id };
    if (viewer?.role !== Role.ADMIN) {
      const visible: FilterQuery<Review>[] = [{ hidden: { $ne: true } }];
      if (viewer) visible.push({ userId: new Types.ObjectId(viewer.id) });
      filter.$or = visible;
    }

    const page = q.page ?? 1;
    const limit = q.limit ?? 10;
    const [rows, total] = await Promise.all([
      this.reviews
        .find(filter)
        .populate('userId', 'name firstName status') // display name only, never email or password
        .sort({ createdAt: -1, _id: -1 })
        .skip((page - 1) * limit)
        .limit(limit)
        .lean(),
      this.reviews.countDocuments(filter),
    ]);

    const items = rows.map((r) => {
      const u = r.userId as unknown as { _id: Types.ObjectId; name?: string; firstName?: string; status?: AccountStatus } | null;
      // ACC-12: reviews of deactivated accounts stay, but are shown as "Deleted user"
      const deleted = !u || u.status === AccountStatus.DEACTIVATED;
      const dates = r as unknown as { createdAt?: Date; updatedAt?: Date };
      return {
        id: r._id,
        rating: r.rating,
        text: r.text,
        hidden: r.hidden,
        reply: r.reply,
        author: deleted ? { id: null, name: 'Deleted user' } : { id: u._id, name: u.name ?? u.firstName ?? 'Guest' },
        createdAt: dates.createdAt,
        updatedAt: dates.updatedAt,
      };
    });
    return {
      hotelId: hotel._id,
      averageRating: hotel.averageRating,
      ratingCount: hotel.ratingCount,
      items,
      page,
      limit,
      total,
      totalPages: Math.ceil(total / limit),
    };
  }
}