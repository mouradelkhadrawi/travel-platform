import { Prop, Schema, SchemaFactory } from '@nestjs/mongoose';
import { HydratedDocument, Types, SchemaTypes } from 'mongoose';

/** GEN-07: append-only record of important admin / moderation actions. Never updated or deleted. */
@Schema({ timestamps: { createdAt: true, updatedAt: false } })
export class AuditLog {
  @Prop({ type: SchemaTypes.ObjectId, ref: 'User', index: true }) actorId?: Types.ObjectId; // undefined = system
  @Prop() actorRole?: string;
  @Prop({ required: true, index: true }) action: string; // e.g. ACCOUNT_SUSPENDED, REPORT_RESOLVED
  @Prop({ required: true }) targetType: string; // user, hotel, airline, post, booking...
  @Prop({ type: SchemaTypes.ObjectId, index: true }) targetId?: Types.ObjectId;
  @Prop({ type: Object }) details?: Record<string, unknown>;
  @Prop() ip?: string;
}

export type AuditLogDocument = HydratedDocument<AuditLog>;
export const AuditLogSchema = SchemaFactory.createForClass(AuditLog);
AuditLogSchema.index({ createdAt: -1 });
