import { Prop, Schema, SchemaFactory } from '@nestjs/mongoose';
import { HydratedDocument, Types, SchemaTypes } from 'mongoose';
import { CabinClass, FlightStatus } from '../../common/enums';

/**
 * FLT-04 cabin inventory - EMBEDDED in the flight on purpose:
 * MongoDB updates a single document atomically, so
 *   findOneAndUpdate({ _id, cabins: { $elemMatch: { _id: c, availableSeats: { $gte: n } } } },
 *                    { $inc: { 'cabins.$.availableSeats': -n } })
 * can never oversell, even with many simultaneous requests (FLT-22). See FlightBookingsService.hold().
 *
 * availableSeats = totalSeats - booked - held (FLT-11). booked+held = totalSeats - availableSeats.
 */
@Schema()
export class Cabin {
  _id: Types.ObjectId;
  @Prop({ type: String, enum: CabinClass, required: true }) cabinClass: CabinClass;
  @Prop({ required: true, min: 1 }) totalSeats: number;
  @Prop({ required: true, min: 0 }) availableSeats: number;
  /** Fare per adult/child seat in the PLATFORM currency (PAY-04). Infants pay 10% (FLT-12). */
  @Prop({ required: true, min: 0.01 }) price: number;
  @Prop({ required: true, min: 0 }) freeBags: number; // free baggage allowance (bag count)
  @Prop({ required: true, min: 1 }) maxKgPerBag: number; // also the max weight of each EXTRA bag (FLT-08)
}
export const CabinSchema = SchemaFactory.createForClass(Cabin);

@Schema({ timestamps: true })
export class Flight {
  @Prop({ type: SchemaTypes.ObjectId, ref: 'Airline', required: true, index: true }) airlineId: Types.ObjectId;
  @Prop({ required: true, uppercase: true, trim: true }) flightNumber: string; // e.g. MS777

  // IATA codes of seeded airports (FLT-02)
  @Prop({ required: true, uppercase: true }) originAirport: string;
  @Prop({ required: true, uppercase: true }) destinationAirport: string;

  /** UTC (FLT-03). Moderator enters LOCAL times; FlightsService converts with Airport.timeZone. */
  @Prop({ required: true, index: true }) departureTime: Date;
  @Prop({ required: true }) arrivalTime: Date;
  @Prop({ required: true }) durationMinutes: number;
  /** "YYYY-MM-DD" in the ORIGIN airport's zone. Used for search (FLT-11) and the duplicate rule (FLT-03). */
  @Prop({ required: true }) departureLocalDate: string;

  @Prop({ type: [CabinSchema], default: [] }) cabins: Cabin[];

  @Prop({ type: String, enum: FlightStatus, default: FlightStatus.SCHEDULED, index: true }) status: FlightStatus;
  @Prop() cancelledAt?: Date;

  // Copy of Airline.isActive so search is a single query (kept in sync by AdminService on deactivate/reactivate).
  @Prop({ default: true }) airlineActive: boolean;
}

export type FlightDocument = HydratedDocument<Flight>;
export const FlightSchema = SchemaFactory.createForClass(Flight);
// FLT-11 search index
FlightSchema.index({ originAirport: 1, destinationAirport: 1, departureLocalDate: 1, status: 1 });
// FLT-03: no duplicate flight number for the same airline on the same departure date - enforced by the DB
FlightSchema.index({ airlineId: 1, flightNumber: 1, departureLocalDate: 1 }, { unique: true });
