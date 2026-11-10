import { Prop, Schema, SchemaFactory } from '@nestjs/mongoose';
import { HydratedDocument, Types, SchemaTypes } from 'mongoose';

/** FLT-08: price per extra bag (>0) and max extra bags per passenger (>=0).
 *  Max weight per extra bag = the cabin's free-baggage max weight (FLT-04). */
@Schema({ _id: false })
export class ExtraBaggagePolicy {
  @Prop({ required: true, min: 0.01 }) pricePerBag: number;
  @Prop({ required: true, min: 0 }) maxExtraBagsPerPassenger: number;
}

/**
 * FLT-09 / HTL-10: refund tier. Selection rule: use the tier with the HIGHEST threshold that is
 * <= days remaining; none applies -> 0%. See common/utils/refund.ts.
 * Example [{7,100},{2,50}]: 10 days before -> 100%, 3 days -> 50%, 1 day -> 0%.
 */
@Schema({ _id: false })
export class RefundTier {
  @Prop({ required: true, min: 0 }) minDaysBefore: number; // integer, unique within the policy
  @Prop({ required: true, min: 0, max: 100 }) refundPercent: number;
}

@Schema({ timestamps: true })
export class Airline {
  @Prop({ required: true, trim: true }) name: string;
  @Prop({ required: true, uppercase: true, trim: true, unique: true }) code: string; // e.g. "MS"
  @Prop() logoUrl?: string; // GEN-08: 1 logo per airline

  /** ACC-13: set when the admin creates the moderator. Unique -> one moderator per airline. */
  @Prop({ type: SchemaTypes.ObjectId, ref: 'User' }) moderatorId?: Types.ObjectId;

  /** ACC-15: deactivated airlines are hidden from search and can't be booked; confirmed bookings stay valid. */
  @Prop({ default: true, index: true }) isActive: boolean;

  @Prop({ type: ExtraBaggagePolicy }) extraBaggage?: ExtraBaggagePolicy;
  @Prop({ type: [RefundTier], default: [] }) cancellationTiers: RefundTier[];
  /** Bumped on every policy change; bookings store the snapshot they accepted (PAY-02). */
  @Prop({ default: 1 }) policyVersion: number;
}

export type AirlineDocument = HydratedDocument<Airline>;
export const AirlineSchema = SchemaFactory.createForClass(Airline);
AirlineSchema.index({ moderatorId: 1 }, { unique: true, partialFilterExpression: { moderatorId: { $exists: true } } });
