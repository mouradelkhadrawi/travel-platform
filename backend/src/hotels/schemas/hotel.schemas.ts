import { Prop, Schema, SchemaFactory } from '@nestjs/mongoose';
import { HydratedDocument, Types, SchemaTypes } from 'mongoose';
import { RefundTier } from '../../airlines/schemas/airline.schema';

@Schema()
export class HotelImage {
  _id: Types.ObjectId;
  @Prop({ required: true }) url: string;
}
const HotelImageSchema = SchemaFactory.createForClass(HotelImage);

/** HTL-01 (admin creates, moderator edits) */
@Schema({ timestamps: true })
export class Hotel {
  @Prop({ required: true, trim: true }) name: string;
  @Prop({ required: true }) address: string;
  @Prop({ required: true, index: true }) cityId: string; // seeded City.cityId (GEN-12)
  @Prop({ required: true }) cityName: string; // denormalised for search/display
  @Prop({ required: true, uppercase: true, index: true }) countryCode: string;
  @Prop() description?: string;
  @Prop({ type: [HotelImageSchema], default: [] }) images: HotelImage[]; // max 5 (GEN-08)
  @Prop({ min: 1, max: 5 }) starRating?: number;
  @Prop({ type: [String], default: [] }) amenities: string[];

  @Prop({ default: '14:00' }) checkInTime: string; // HTL-09 "HH:mm"
  @Prop({ default: '12:00' }) checkOutTime: string;
  @Prop({ type: [RefundTier], default: [] }) cancellationTiers: RefundTier[]; // HTL-10 (minDaysBefore = days before check-in)
  @Prop({ default: 1 }) policyVersion: number;

  @Prop({ type: SchemaTypes.ObjectId, ref: 'User' }) moderatorId?: Types.ObjectId; // ACC-13
  @Prop({ default: true, index: true }) isActive: boolean; // ACC-15

  // HTL-12 / HTL-24: kept in sync when reviews change
  @Prop({ default: 0 }) averageRating: number;
  @Prop({ default: 0 }) ratingCount: number;
}

/** HTL-04: a date range when the room is bookable. Ranges of one room must not overlap. */
@Schema({ _id: true })
export class AvailabilityRange {
  _id: Types.ObjectId;
  @Prop({ required: true }) from: Date; // first bookable night (UTC midnight)
  @Prop({ required: true }) to: Date; // last bookable night, inclusive
}
const AvailabilityRangeSchema = SchemaFactory.createForClass(AvailabilityRange);

/** HTL-03: one individually bookable unit. Referenced (not embedded) - changes independently of the hotel. */
@Schema({ timestamps: true })
export class Room {
  @Prop({ type: SchemaTypes.ObjectId, ref: 'Hotel', required: true, index: true }) hotelId: Types.ObjectId;
  @Prop({ required: true, trim: true }) roomNumber: string; // unique within the hotel (index below)
  @Prop({ required: true }) roomType: string; // e.g. Single, Double, Suite
  @Prop({ required: true, min: 1 }) beds: number;
  @Prop({ required: true, min: 1 }) maxOccupancy: number;
  @Prop({ required: true, min: 0.01 }) pricePerNight: number; // platform currency (PAY-04)
  @Prop({ type: [AvailabilityRangeSchema], default: [] }) availability: AvailabilityRange[];
  @Prop({ default: true }) isActive: boolean; // HTL-06 deactivated rooms are excluded from search
  @Prop({ default: false }) everReserved: boolean; // HTL-06 deletion only if never reserved
}

/**
 * Concurrency design for hotels (HTL-16/18):
 * one document per (room, night) that is NOT free. A UNIQUE index on {roomId, date}
 * means two reservations can never take the same room on the same night - the second insert
 * fails with duplicate key (11000). Multi-room reservations insert all nights inside ONE
 * MongoDB transaction, so it's all-or-nothing ("nothing is held").
 *
 * kind: HELD (Pending Payment, expiresAt set) | BOOKED (Confirmed) | BLOCKED (HTL-06, moderator)
 * A room is free on night D if: D is inside one of room.availability AND no RoomNight {roomId, D} exists.
 */
@Schema({ timestamps: true })
export class RoomNight {
  @Prop({ type: SchemaTypes.ObjectId, ref: 'Room', required: true }) roomId: Types.ObjectId;
  @Prop({ type: SchemaTypes.ObjectId, ref: 'Hotel', required: true, index: true }) hotelId: Types.ObjectId;
  @Prop({ required: true }) date: Date; // UTC midnight of the night
  @Prop({ enum: ['HELD', 'BOOKED', 'BLOCKED'], required: true }) kind: string;
  @Prop({ type: SchemaTypes.ObjectId, ref: 'HotelBooking' }) bookingId?: Types.ObjectId;
  @Prop() expiresAt?: Date;
}

export const HotelSchema = SchemaFactory.createForClass(Hotel);
export const RoomSchema = SchemaFactory.createForClass(Room);
export const RoomNightSchema = SchemaFactory.createForClass(RoomNight);
HotelSchema.index({ cityId: 1, isActive: 1 });
HotelSchema.index({ countryCode: 1, isActive: 1 });
HotelSchema.index({ moderatorId: 1 }, { unique: true, partialFilterExpression: { moderatorId: { $exists: true } } });
RoomSchema.index({ hotelId: 1, roomNumber: 1 }, { unique: true }); // HTL-03
RoomNightSchema.index({ roomId: 1, date: 1 }, { unique: true });
RoomNightSchema.index({ kind: 1, expiresAt: 1 });

export type HotelDocument = HydratedDocument<Hotel>;
export type RoomDocument = HydratedDocument<Room>;
