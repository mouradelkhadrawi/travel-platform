import { BadRequestException, ConflictException, Injectable, NotFoundException } from '@nestjs/common';
import { InjectModel } from '@nestjs/mongoose';
import { Model, Types } from 'mongoose';
import { User, UserDocument } from './schemas/user.schema';
import { UpdateProfileDto } from './dto/user.dto';
import { AccountStatus, BookingStatus, Role } from '../common/enums';
import { hashPassword, verifyPassword } from '../auth/password.util';
import { AuditService } from '../audit/audit.module';
import { SessionsService } from './sessions.service';
import { ReferenceService } from '../reference/reference.module';
import { FlightBooking } from '../flight-bookings/schemas/flight-booking.schema';
import { HotelBooking } from '../hotel-bookings/schemas/hotel-booking.schemas';

export interface CreateUserInput {
  email: string;
  password: string;
  name: string;
  phone?: string;
  role?: Role;
  termsAcceptedAt?: Date;
  mustChangePassword?: boolean;
  assignment?: User['assignment'];
}

@Injectable()
export class UsersService {
  constructor(
    @InjectModel(User.name) private readonly userModel: Model<User>,
    @InjectModel(FlightBooking.name) private readonly flightBookings: Model<FlightBooking>,
    @InjectModel(HotelBooking.name) private readonly hotelBookings: Model<HotelBooking>,
    private readonly sessions: SessionsService,
    private readonly ref: ReferenceService,
    private readonly audit: AuditService,
  ) {}

  /** Removes internal fields before returning a user to any client. */
  static toPublic(u: UserDocument | (User & { _id: Types.ObjectId })) {
    const o = ('toObject' in u ? (u as UserDocument).toObject() : { ...u }) as Partial<User> & { _id: Types.ObjectId };
    delete o.passwordHash;
    delete o.failedLoginAttempts;
    delete o.lockUntil;
    return o;
  }

  async create(input: CreateUserInput): Promise<UserDocument> {
    const email = input.email.toLowerCase().trim();
    // ACC-01: unique email. The unique index is the real guarantee; this gives a field-level message first.
    if (await this.userModel.exists({ email })) {
      throw new ConflictException({ message: 'Email is already registered', details: ['email'] });
    }
    const { password, ...rest } = input;
    return this.userModel.create({ ...rest, email, passwordHash: await hashPassword(password), role: input.role ?? Role.USER });
  }

  findByEmailWithSecrets(email: string) {
    return this.userModel
      .findOne({ email: email.toLowerCase().trim() })
      .select('+passwordHash +failedLoginAttempts +lockUntil');
  }

  findById(id: string) {
    return this.userModel.findById(id);
  }

  async getOrThrow(id: string) {
    const u = await this.userModel.findById(id);
    if (!u) throw new NotFoundException('User not found');
    return u;
  }

  async getProfile(id: string) {
    return UsersService.toPublic(await this.getOrThrow(id));
  }

  /** ACC-09: saves only if every field passes validation (DTO + supported-currency check). */
  async updateProfile(id: string, dto: UpdateProfileDto) {
    if (dto.preferredCurrency && !(await this.ref.isSupportedCurrency(dto.preferredCurrency))) {
      throw new BadRequestException({ message: 'Validation failed', details: ['preferredCurrency must be a supported currency'] });
    }
    const u = await this.userModel.findByIdAndUpdate(id, { $set: dto }, { new: true, runValidators: true });
    if (!u) throw new NotFoundException('User not found');
    return UsersService.toPublic(u);
  }

  /**
   * ACC-12: blocked while the user has upcoming CONFIRMED bookings.
   * Soft-deactivation: the document stays because bookings/payments reference it.
   * Other modules must hide the user's posts and public itineraries and show their
   * comments/reviews as "Deleted user" when author.status === DEACTIVATED.
   */
  async deactivate(id: string, password: string) {
    const u = await this.userModel.findById(id).select('+passwordHash');
    if (!u) throw new NotFoundException('User not found');
    if (!(await verifyPassword(password, u.passwordHash))) {
      throw new BadRequestException({ message: 'Password is incorrect', details: ['password'] });
    }

    const now = new Date();
    const userId = new Types.ObjectId(id);
    const [upcomingFlights, upcomingStays] = await Promise.all([
      this.flightBookings.countDocuments({ userId, status: BookingStatus.CONFIRMED, 'segments.0.departureTime': { $gt: now } }),
      this.hotelBookings.countDocuments({ userId, status: BookingStatus.CONFIRMED, checkOut: { $gt: now } }),
    ]);
    if (upcomingFlights + upcomingStays > 0) {
      throw new ConflictException('You have upcoming confirmed bookings. Cancel them before deactivating your account.');
    }

    u.status = AccountStatus.DEACTIVATED;
    u.deactivatedAt = now;
    await u.save();
    await this.sessions.revokeAllForUser(id);
    await this.audit.log({ actor: { id, email: u.email, role: u.role, sessionId: '' }, action: 'ACCOUNT_DEACTIVATED', targetType: 'user', targetId: id });
  }
}

