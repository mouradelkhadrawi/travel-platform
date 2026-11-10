import { Prop, Schema, SchemaFactory } from '@nestjs/mongoose';
import { HydratedDocument, Types, SchemaTypes } from 'mongoose';
import { BookingStatus, CabinClass, PassengerType } from '../../common/enums';

/** FLT-19 */
@Schema()
export class Passenger {
  _id: Types.ObjectId;
  @Prop({ type: String, enum: PassengerType, required: true }) type: PassengerType; // validated against DOB
  @Prop({ required: true }) fullName: string;
  @Prop({ required: true }) dateOfBirth: Date;
  @Prop({ required: true }) documentNumber: string; // passport / ID
  @Prop({ default: 0, min: 0 }) extraBags: number;
  @Prop({ default: 0, min: 0 }) extraBaggageKg: number; // <= extraBags x cabin.maxKgPerBag
  @Prop() ticketNumber?: string; // issued on confirmation (FLT-23)
  @Prop() seat?: string; // FLT-28 optional
}
export const PassengerSchema = SchemaFactory.createForClass(Passenger);

/**
 * One leg. Round trip = 2 segments, ONE booking, ONE payment, ONE reference (FLT-12a).
 * All prices are SNAPSHOTS: later price edits never change this booking (FLT-05).
 */
@Schema({ _id: false })
export class FlightSegment {
  @Prop({ type: SchemaTypes.ObjectId, ref: 'Flight', required: true }) flightId: Types.ObjectId;
  @Prop({ type: SchemaTypes.ObjectId, ref: 'Airline', required: true }) airlineId: Types.ObjectId;
  @Prop({ type: SchemaTypes.ObjectId, required: true }) cabinId: Types.ObjectId;
  @Prop({ type: String, enum: CabinClass, required: true }) cabinClass: CabinClass;
  @Prop({ required: true }) flightNumber: string;
  @Prop({ required: true }) originAirport: string;
  @Prop({ required: true }) destinationAirport: string;
  @Prop({ required: true }) departureTime: Date;
  @Prop({ required: true }) arrivalTime: Date;
  @Prop({ required: true }) seats: number; // adults + children (infants take no seat)
  @Prop({ required: true }) farePerSeat: number;
  @Prop({ required: true }) fareTotal: number; // seats x fare + infants x 10% fare
  @Prop({ default: 0 }) baggageFee: number;
  @Prop({ type: Object }) policySnapshot?: Record<string, unknown>; // tiers + baggage at booking time
}

/** PAY-02: what the user agreed to, and when. */
@Schema({ _id: false })
export class PolicyAcceptance {
  @Prop({ required: true }) acceptedAt: Date;
  @Prop({ type: Object, required: true }) policySnapshot: Record<string, unknown>;
}

@Schema({ timestamps: true })
export class FlightBooking {
  @Prop({ type: SchemaTypes.ObjectId, ref: 'User', required: true, index: true }) userId: Types.ObjectId;
  /** Unique booking reference (FLT-23), e.g. "FL-7K3Q9X". */
  @Prop({ required: true, unique: true }) reference: string;
  @Prop({ enum: ['ONE_WAY', 'ROUND_TRIP'], required: true }) tripType: string;

  @Prop({ type: [FlightSegment], required: true }) segments: FlightSegment[];
  @Prop({ type: [PassengerSchema], required: true }) passengers: Passenger[];

  @Prop({ required: true }) fareTotal: number;
  @Prop({ default: 0 }) baggageFee: number;
  @Prop({ required: true }) totalPrice: number;
  @Prop({ required: true, uppercase: true }) currency: string; // platform currency (PAY-04)

  @Prop({ type: String, enum: BookingStatus, default: BookingStatus.PENDING_PAYMENT, index: true }) status: BookingStatus;
  /** FLT-22: PENDING_PAYMENT bookings expire at this time and their seats are released. */
  @Prop() holdExpiresAt?: Date;

  @Prop({ type: PolicyAcceptance }) policyAcceptance?: PolicyAcceptance;
  @Prop({ type: SchemaTypes.ObjectId, ref: 'Payment' }) paymentId?: Types.ObjectId;
  @Prop() confirmedAt?: Date;
  @Prop() cancelledAt?: Date;
  @Prop({ enum: ['USER', 'AIRLINE'] }) cancelledBy?: string;
  @Prop({ type: SchemaTypes.ObjectId, ref: 'Refund' }) refundId?: Types.ObjectId;
}

export type FlightBookingDocument = HydratedDocument<FlightBooking>;
export const FlightBookingSchema = SchemaFactory.createForClass(FlightBooking);
FlightBookingSchema.index({ status: 1, holdExpiresAt: 1 }); // expiry job
FlightBookingSchema.index({ 'segments.flightId': 1, status: 1 }); // FLT-29 bookings per flight
FlightBookingSchema.index({ 'segments.airlineId': 1, status: 1 }); // ACC-15 notifications
