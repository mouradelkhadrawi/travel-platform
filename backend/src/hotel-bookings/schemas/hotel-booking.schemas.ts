import { Prop, Schema, SchemaFactory } from '@nestjs/mongoose';
import { HydratedDocument, Types, SchemaTypes } from 'mongoose';
import { BookingStatus } from '../../common/enums';
import { PolicyAcceptance } from '../../flight-bookings/schemas/flight-booking.schema';

/** HTL-16: guests are assigned per room; adults + children <= room.maxOccupancy. */
@Schema({ _id: false })
export class BookedRoom {
  @Prop({ type: SchemaTypes.ObjectId, ref: 'Room', required: true }) roomId: Types.ObjectId;
  @Prop({ required: true }) roomNumber: string; // snapshot
  @Prop({ required: true }) roomType: string;
  @Prop({ required: true, min: 0 }) adults: number;
  @Prop({ type: [Number], default: [] }) childAges: number[]; // ages 0-17
  @Prop({ required: true }) pricePerNight: number; // snapshot at booking time
  @Prop({ required: true }) subtotal: number; // nights x pricePerNight
}

/** HTL-16/18: several rooms in the SAME hotel, SAME dates = ONE reservation = one payment. */
@Schema({ timestamps: true })
export class HotelBooking {
  @Prop({ type: SchemaTypes.ObjectId, ref: 'User', required: true, index: true }) userId: Types.ObjectId;
  @Prop({ type: SchemaTypes.ObjectId, ref: 'Hotel', required: true, index: true }) hotelId: Types.ObjectId;
  @Prop({ required: true }) hotelName: string;
  @Prop({ required: true, unique: true }) reference: string;
  @Prop({ type: [BookedRoom], required: true }) rooms: BookedRoom[];
  @Prop({ required: true }) checkIn: Date; // UTC midnight, first night
  @Prop({ required: true }) checkOut: Date; // UTC midnight, departure day (exclusive)
  @Prop({ required: true }) nights: number;
  @Prop({ required: true }) totalPrice: number;
  @Prop({ required: true, uppercase: true }) currency: string; // platform currency (PAY-04)
  @Prop({ type: String, enum: BookingStatus, default: BookingStatus.PENDING_PAYMENT, index: true }) status: BookingStatus;
  @Prop() holdExpiresAt?: Date; // 10 minutes (HTL-18)
  @Prop({ type: Object }) policySnapshot?: Record<string, unknown>;
  @Prop({ type: PolicyAcceptance }) policyAcceptance?: PolicyAcceptance;
  @Prop({ type: SchemaTypes.ObjectId, ref: 'Payment' }) paymentId?: Types.ObjectId;
  @Prop() confirmedAt?: Date;
  @Prop() cancelledAt?: Date;
  @Prop({ type: SchemaTypes.ObjectId, ref: 'Refund' }) refundId?: Types.ObjectId;
}

/** HTL-23: one rating per COMPLETED reservation (unique bookingId), editable & deletable. */
@Schema({ timestamps: true })
export class Review {
  @Prop({ type: SchemaTypes.ObjectId, ref: 'Hotel', required: true, index: true }) hotelId: Types.ObjectId;
  @Prop({ type: SchemaTypes.ObjectId, ref: 'HotelBooking', required: true, unique: true }) bookingId: Types.ObjectId;
  @Prop({ type: SchemaTypes.ObjectId, ref: 'User', required: true }) userId: Types.ObjectId;
  @Prop({ required: true, min: 1, max: 5 }) rating: number;
  @Prop({ maxlength: 1000 }) text?: string;
  @Prop({ default: false }) hidden: boolean; // GEN-10
  @Prop({ type: Object }) reply?: { text: string; repliedAt: Date }; // HTL-26 optional
}

export const HotelBookingSchema = SchemaFactory.createForClass(HotelBooking);
export const ReviewSchema = SchemaFactory.createForClass(Review);
HotelBookingSchema.index({ status: 1, holdExpiresAt: 1 });
ReviewSchema.index({ hotelId: 1, createdAt: -1 }); // HTL-24 newest first
export type HotelBookingDocument = HydratedDocument<HotelBooking>;
