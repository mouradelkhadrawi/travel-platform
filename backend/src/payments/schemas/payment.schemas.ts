import { Prop, Schema, SchemaFactory } from '@nestjs/mongoose';
import { HydratedDocument, Types, SchemaTypes } from 'mongoose';
import { PaymentStatus, RefundStatus } from '../../common/enums';

/**
 * PAY-01: Stripe TEST mode. Card details never reach the backend (Stripe Elements). We store ONLY
 * the Stripe payment id, amount, currency and status (+ links to the booking). A booking becomes CONFIRMED only when the backend has verified the
 * payment (webhook `payment_intent.succeeded`, or retrieving the intent server-side).
 */
@Schema({ timestamps: true })
export class Payment {
  @Prop({ enum: ['flight', 'hotel'], required: true }) bookingType: string;
  @Prop({ type: SchemaTypes.ObjectId, required: true, index: true }) bookingId: Types.ObjectId;
  @Prop({ type: SchemaTypes.ObjectId, ref: 'User', required: true, index: true }) userId: Types.ObjectId;
  @Prop({ required: true, min: 0 }) amount: number; // major units (e.g. 120.50). Stripe needs minor units (12050)
  @Prop({ required: true, uppercase: true }) currency: string;
  @Prop({ unique: true, sparse: true }) stripePaymentIntentId?: string;
  @Prop({ type: String, enum: PaymentStatus, default: PaymentStatus.PENDING }) status: PaymentStatus;
  @Prop() failureReason?: string; // shown so the user can retry (PAY-01)
  @Prop() paidAt?: Date;
}

@Schema({ timestamps: true })
export class Refund {
  @Prop({ type: SchemaTypes.ObjectId, ref: 'Payment', required: true, index: true }) paymentId: Types.ObjectId;
  @Prop({ enum: ['flight', 'hotel'], required: true }) bookingType: string;
  @Prop({ type: SchemaTypes.ObjectId, required: true }) bookingId: Types.ObjectId;
  @Prop({ type: SchemaTypes.ObjectId, ref: 'User', required: true }) userId: Types.ObjectId;
  @Prop({ required: true, min: 0 }) amount: number;
  @Prop({ required: true }) refundPercent: number;
  @Prop({ type: Object }) policyApplied?: Record<string, unknown>; // which tier matched, days remaining
  @Prop() stripeRefundId?: string;
  @Prop({ type: String, enum: RefundStatus, default: RefundStatus.PENDING }) status: RefundStatus;
  @Prop({ enum: ['USER_CANCELLATION', 'PROVIDER_CANCELLATION', 'PAID_AFTER_EXPIRY'] }) reason?: string; // provider = 100% (PAY-03)
  @Prop() failureReason?: string;
}

export const PaymentSchema = SchemaFactory.createForClass(Payment);
export const RefundSchema = SchemaFactory.createForClass(Refund);
RefundSchema.index({ stripeRefundId: 1 }, { sparse: true });
PaymentSchema.index({ bookingId: 1, createdAt: -1 });
export type PaymentDocument = HydratedDocument<Payment>;
export type RefundDocument = HydratedDocument<Refund>;
