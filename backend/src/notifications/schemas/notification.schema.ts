import { Prop, Schema, SchemaFactory } from '@nestjs/mongoose';
import { HydratedDocument, Types, SchemaTypes } from 'mongoose';

/** GEN: mandatory in-app notifications (booking confirmed, flight cancelled, provider deactivated, ...). */
@Schema({ timestamps: true })
export class Notification {
  @Prop({ type: SchemaTypes.ObjectId, ref: 'User', required: true, index: true }) userId: Types.ObjectId;
  @Prop({ required: true }) type: string; // BOOKING_CONFIRMED, FLIGHT_CANCELLED, REFUND_ISSUED ...
  @Prop({ required: true }) title: string;
  @Prop({ required: true }) message: string;
  @Prop() link?: string; // frontend route, e.g. /bookings/flights/123
  @Prop({ default: false, index: true }) read: boolean;
}

export type NotificationDocument = HydratedDocument<Notification>;
export const NotificationSchema = SchemaFactory.createForClass(Notification);
NotificationSchema.index({ userId: 1, createdAt: -1 });
