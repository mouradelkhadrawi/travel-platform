import { Prop, Schema, SchemaFactory } from '@nestjs/mongoose';
import { HydratedDocument, Types, SchemaTypes } from 'mongoose';
import { AccountStatus, ProviderType, Role } from '../../common/enums';

/**
 * ACC-13: a moderator is linked to EXACTLY ONE airline or hotel, set by the admin when
 * the moderator account is created. Embedded: small and owned by the account.
 */
@Schema({ _id: false })
export class ModeratorAssignment {
  @Prop({ type: String, enum: ProviderType, required: true }) providerType: ProviderType;
  @Prop({ type: SchemaTypes.ObjectId, required: true }) providerId: Types.ObjectId; // Airline or Hotel _id
}

@Schema({ timestamps: true }) // createdAt = registration date (ACC-14) / join date (BLG-12)
export class User {
  @Prop({ required: true, unique: true, lowercase: true, trim: true })
  email: string;

  /** GEN-13: salted bcrypt hash only. select:false -> never returned unless asked with .select('+passwordHash') */
  @Prop({ required: true, select: false })
  passwordHash: string;

  @Prop({ required: true, trim: true }) name: string;
  @Prop({ trim: true }) phone?: string;
  /** ACC-09 / ITN-18: one of the supported currencies (Countries.csv). Itinerary budgets are shown in it. */
  @Prop({ uppercase: true, default: 'USD' }) preferredCurrency: string;

  @Prop({ type: String, enum: Role, default: Role.USER, index: true })
  role: Role;

  @Prop({ type: String, enum: AccountStatus, default: AccountStatus.ACTIVE, index: true })
  status: AccountStatus;

  @Prop({ type: ModeratorAssignment })
  assignment?: ModeratorAssignment;

  /** ACC-01 consent checkbox. */
  @Prop() termsAcceptedAt?: Date;

  // --- security bookkeeping ---
  @Prop({ default: 0, select: false }) failedLoginAttempts: number; // ACC-05
  @Prop({ select: false }) lockUntil?: Date;
  /** ACC-07a / ACC-13: temporary password set by admin -> must be changed before anything else. */
  @Prop({ default: false }) mustChangePassword: boolean;
  @Prop() lastLoginAt?: Date;
  @Prop() suspendedReason?: string;
  @Prop() deactivatedAt?: Date;
}

export type UserDocument = HydratedDocument<User>;
export const UserSchema = SchemaFactory.createForClass(User);

/**
 * ACC-06 / ACC-19: one document per login (per device).
 * - the refresh token is stored only as a SHA-256 hash
 * - logout revokes just this session; password change / suspension revoke all of a user's sessions
 * - lastActivityAt implements the 30-minute idle timeout
 */
@Schema({ timestamps: true })
export class Session {
  @Prop({ type: SchemaTypes.ObjectId, ref: 'User', required: true, index: true }) userId: Types.ObjectId;
  @Prop({ required: true, unique: true }) refreshTokenHash: string;
  @Prop({ required: true }) lastActivityAt: Date;
  @Prop() revokedAt?: Date;
  @Prop() userAgent?: string;
  @Prop() ip?: string;
}
export type SessionDocument = HydratedDocument<Session>;
export const SessionSchema = SchemaFactory.createForClass(Session);
// MongoDB deletes sessions automatically 1 day after last activity (housekeeping only;
// the 30-minute rule is enforced in code).
SessionSchema.index({ lastActivityAt: 1 }, { expireAfterSeconds: 24 * 3600 });
