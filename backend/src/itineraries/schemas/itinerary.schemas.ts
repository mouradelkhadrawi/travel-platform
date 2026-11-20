import { Prop, Schema, SchemaFactory } from '@nestjs/mongoose';
import { HydratedDocument, Types, SchemaTypes } from 'mongoose';
import { BudgetCategory, Visibility } from '../../common/enums';

/**
 * Itinerary design: days, activities, budget entries and transport costs are EMBEDDED.
 * They are bounded, belong to exactly one itinerary, and are always read together,
 * so one document = one read and atomic updates when reordering days.
 *
 * Day DATES are NOT stored (ITN-05/07/08): date of day = startDate + (order - 1) days.
 * Reordering/deleting only rewrites `order`, so dates can never get out of sync.
 */

@Schema()
export class ActivityImage {
  _id: Types.ObjectId;
  @Prop({ required: true }) url: string;
  @Prop() caption?: string;
}
const ActivityImageSchema = SchemaFactory.createForClass(ActivityImage);

/** ITN-10: name, description, optional time, optional cost (counted under ACTIVITIES in ITN-14). */
@Schema()
export class Activity {
  _id: Types.ObjectId;
  @Prop({ required: true, trim: true, maxlength: 100 }) name: string;
  @Prop({ maxlength: 2000 }) description?: string;
  @Prop() time?: string; // "HH:mm"
  @Prop({ min: 0 }) cost?: number;
  @Prop({ uppercase: true }) costCurrency?: string; // required when cost is set
  @Prop() attractionId?: string; // optional link to a seeded Attraction
  @Prop({ type: [ActivityImageSchema], default: [] }) images: ActivityImage[]; // max 5 (GEN-08)
}
const ActivitySchema = SchemaFactory.createForClass(Activity);

/** ITN-14: non-negative entries per day for food / accommodation / in-city transport / activities, in a selected currency. */
@Schema()
export class BudgetEntry {
  _id: Types.ObjectId;
  @Prop({ type: String, enum: BudgetCategory, required: true }) category: BudgetCategory;
  @Prop({ required: true, min: 0 }) amount: number;
  @Prop({ required: true, uppercase: true }) currency: string;
  @Prop() description?: string;
}
const BudgetEntrySchema = SchemaFactory.createForClass(BudgetEntry);

@Schema()
export class ItineraryDay {
  _id: Types.ObjectId;
  @Prop({ required: true, min: 1 }) order: number; // 1-based, always contiguous (max 60 days, ITN-05)
  @Prop({ required: true }) cityId: string; // required (ITN-09), from the seeded city list
  @Prop({ required: true }) cityName: string;
  @Prop() notes?: string;
  @Prop({ type: [ActivitySchema], default: [] }) activities: Activity[];
  @Prop({ type: [BudgetEntrySchema], default: [] }) budgets: BudgetEntry[];
}
const ItineraryDaySchema = SchemaFactory.createForClass(ItineraryDay);

/** ITN-16: intercity transport (mode, from-city, to-city, amount, currency, day). */
@Schema()
export class TransportCost {
  _id: Types.ObjectId;
  @Prop({ enum: ['FLIGHT', 'TRAIN', 'BUS', 'CAR', 'FERRY', 'OTHER'], required: true }) mode: string;
  @Prop({ required: true }) fromCityId: string;
  @Prop({ required: true }) toCityId: string;
  @Prop() fromCityName?: string; // denormalised for display
  @Prop() toCityName?: string;
  @Prop({ required: true, min: 0 }) amount: number;
  @Prop({ required: true, uppercase: true }) currency: string;
  @Prop({ type: SchemaTypes.ObjectId, required: true }) dayId: Types.ObjectId; // the day the trip happens
}
const TransportCostSchema = SchemaFactory.createForClass(TransportCost);

/** ITN-21: preserved attribution when cloning. */
@Schema({ _id: false })
export class CloneAttribution {
  @Prop({ type: SchemaTypes.ObjectId, ref: 'Itinerary' }) itineraryId: Types.ObjectId;
  @Prop({ type: SchemaTypes.ObjectId, ref: 'User' }) authorId: Types.ObjectId;
  @Prop() authorName: string;
  @Prop() title: string;
  @Prop() clonedAt: Date;
}

// optimisticConcurrency: a save() fails (-> 409) if someone else saved the same itinerary in between,
// so two concurrent edits (e.g. add day + reorder) can never silently overwrite each other.
@Schema({ timestamps: true, optimisticConcurrency: true })
export class Itinerary {
  @Prop({ type: SchemaTypes.ObjectId, ref: 'User', required: true, index: true }) ownerId: Types.ObjectId;
  @Prop({ required: true, trim: true, maxlength: 100 }) title: string; // ITN-01
  @Prop({ type: [String], required: true }) countries: string[]; // ITN-01: one or more country codes
  @Prop({ required: true }) startDate: Date;
  @Prop({ type: String, enum: Visibility, default: Visibility.PRIVATE, index: true }) visibility: Visibility;
  @Prop({ type: [ItineraryDaySchema], default: [] }) days: ItineraryDay[];
  @Prop({ type: [TransportCostSchema], default: [] }) transportCosts: TransportCost[];
  @Prop({ type: CloneAttribution }) clonedFrom?: CloneAttribution;
  @Prop({ default: 0 }) cloneCount: number;
  @Prop({ default: false }) hidden: boolean; // GEN-10 admin moderation
  @Prop({ type: [{ type: SchemaTypes.ObjectId }], default: [] }) attachedBookingIds: Types.ObjectId[]; // ITN-27 optional
}

export const ItinerarySchema = SchemaFactory.createForClass(Itinerary);
ItinerarySchema.index({ visibility: 1, countries: 1 });
ItinerarySchema.index({ 'days.cityId': 1 });
// lookups like PATCH /activities/:id need to find the parent itinerary by sub-document id
ItinerarySchema.index({ 'days.activities._id': 1 });
ItinerarySchema.index({ 'days.budgets._id': 1 });
ItinerarySchema.index({ 'transportCosts._id': 1 });

export type ItineraryDocument = HydratedDocument<Itinerary>;

/** ITN-18: rates fetched once per day and cached; the last cached rates are used when the API is down. */
@Schema({ timestamps: true })
export class ExchangeRate {
  @Prop({ required: true, unique: true, uppercase: true }) base: string;
  @Prop({ type: Object, required: true }) rates: Record<string, number>;
  @Prop({ required: true }) fetchedAt: Date;
  @Prop() rateDate?: string; // date reported by the API, shown to the user
}
export const ExchangeRateSchema = SchemaFactory.createForClass(ExchangeRate);
