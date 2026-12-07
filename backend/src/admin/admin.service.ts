import {
  BadRequestException,
  ConflictException,
  Injectable,
  Logger,
  NotFoundException,
  OnApplicationBootstrap,
} from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { InjectModel } from '@nestjs/mongoose';
import { Model, Types } from 'mongoose';
import { User } from '../users/schemas/user.schema';
import { UsersService } from '../users/users.service';
import { SessionsService } from '../users/sessions.service';
import { Airline } from '../airlines/schemas/airline.schema';
import { Flight } from '../flights/schemas/flight.schema';
import { Hotel } from '../hotels/schemas/hotel.schemas';
import { FlightBooking } from '../flight-bookings/schemas/flight-booking.schema';
import { HotelBooking, Review } from '../hotel-bookings/schemas/hotel-booking.schemas';
import { Comment, Like, Post, Report } from '../blog/schemas/blog.schemas';
import { Itinerary } from '../itineraries/schemas/itinerary.schemas';
import { AuditService } from '../audit/audit.module';
import { NotificationsService } from '../notifications/notifications.module';
import { AuthUser } from '../common/decorators';
import { AccountStatus, BookingStatus, ProviderType, ReportStatus, Role } from '../common/enums';
import { hashPassword } from '../auth/password.util';
import { paginate } from '../common/utils/paginate';
import { deleteImage } from '../common/uploads';
import { ReviewsService } from '../hotel-bookings/reviews.service';
import {
  AccountsQueryDto,
  AdminBookingsQueryDto,
  CreateModeratorDto,
  ReportsQueryDto,
  ResolveReportDto,
  ProvidersQueryDto,
} from './admin.dto';

@Injectable()
export class AdminService implements OnApplicationBootstrap {
  private readonly logger = new Logger(AdminService.name);

  constructor(
    @InjectModel(User.name) private readonly userModel: Model<User>,
    @InjectModel(Airline.name) private readonly airlineModel: Model<Airline>,
    @InjectModel(Flight.name) private readonly flightModel: Model<Flight>,
    @InjectModel(Hotel.name) private readonly hotelModel: Model<Hotel>,
    @InjectModel(FlightBooking.name) private readonly flightBookingModel: Model<FlightBooking>,
    @InjectModel(HotelBooking.name) private readonly hotelBookingModel: Model<HotelBooking>,
    @InjectModel(Report.name) private readonly reportModel: Model<Report>,
    @InjectModel(Post.name) private readonly postModel: Model<Post>,
    @InjectModel(Comment.name) private readonly commentModel: Model<Comment>,
    @InjectModel(Like.name) private readonly likeModel: Model<Like>,
    @InjectModel(Review.name) private readonly reviewModel: Model<Review>,
    @InjectModel(Itinerary.name) private readonly itineraryModel: Model<Itinerary>,
    private readonly users: UsersService,
    private readonly sessions: SessionsService,
    private readonly audit: AuditService,
    private readonly notifications: NotificationsService,
    private readonly config: ConfigService,
    private readonly reviews: ReviewsService,
  ) {}

  /** Spec 6.1: admins are SEEDED, never self-registered. Runs on every start; only creates if missing. */
  async onApplicationBootstrap() {
    const email = this.config.get<string>('admin.email');
    const password = this.config.get<string>('admin.password');
    if (!email || !password) {
      this.logger.warn('ADMIN_EMAIL / ADMIN_PASSWORD not set - skipping admin seeding');
      return;
    }
    if (await this.userModel.exists({ email: email.toLowerCase() })) return;
    await this.users.create({ email, password, name: 'System Admin', role: Role.ADMIN }); // ACC-18
    this.logger.log(`Seeded administrator account ${email}`);
  }

  // ---------------- accounts ----------------

  /** ACC-13 */
  async createModerator(admin: AuthUser, dto: CreateModeratorDto, ip?: string) {
    const type = dto.role === Role.AIRLINE_MODERATOR ? ProviderType.AIRLINE : ProviderType.HOTEL;
    const model = (type === ProviderType.AIRLINE ? this.airlineModel : this.hotelModel) as Model<Airline | Hotel>;
    const provider = await model.findById(dto.providerId);
    if (!provider) throw new NotFoundException({ message: `${type} not found`, details: ['providerId'] });
    if (provider.moderatorId) throw new ConflictException(`This ${type} already has a moderator`);

    const user = await this.users.create({
      name: dto.name,
      email: dto.email,
      password: dto.temporaryPassword,
      role: dto.role,
      mustChangePassword: true,
      assignment: { providerType: type, providerId: provider._id },
    });
    // Conditional update = no two moderators can ever be linked to the same provider.
    const linked = await model.updateOne({ _id: provider._id, moderatorId: { $exists: false } }, { moderatorId: user._id });
    if (!linked.modifiedCount) {
      await user.deleteOne();
      throw new ConflictException(`This ${type} already has a moderator`);
    }
    await this.audit.log({ actor: admin, action: 'MODERATOR_CREATED', targetType: type, targetId: provider._id, details: { moderatorId: user.id }, ip });
    return UsersService.toPublic(user);
  }

  /** ACC-14 */
  listAccounts(q: AccountsQueryDto) {
    const filter: Record<string, unknown> = {};
    if (q.role) filter.role = q.role;
    if (q.status) filter.status = q.status;
    if (q.search) {
      const rx = new RegExp(q.search.replace(/[.*+?^${}()|[\]\\]/g, '\\$&'), 'i'); // escape user input
      filter.$or = [{ email: rx }, { name: rx }];
    }
    return paginate(this.userModel, filter, q, ['createdAt', 'name', 'email'], 'name email role status createdAt assignment');
  }

  /** ACC-15: providers list for the admin (includes inactive ones, unlike public search). */
  listProviders(q: ProvidersQueryDto) {
    const isAirline = q.type === ProviderType.AIRLINE;
    const filter: Record<string, unknown> = {};
    if (q.active) filter.isActive = q.active === 'true';
    if (q.search) {
      const rx = new RegExp(q.search.replace(/[.*+?^${}()|[\]\\]/g, '\\$&'), 'i'); // escape user input
      filter.$or = isAirline ? [{ name: rx }, { code: rx }] : [{ name: rx }, { cityName: rx }];
    }
    const model = (isAirline ? this.airlineModel : this.hotelModel) as Model<Airline | Hotel>;
    const projection = isAirline ? 'name code logoUrl isActive moderatorId createdAt' : 'name cityName countryCode starRating isActive moderatorId createdAt';
    return paginate(model, filter, q, ['createdAt', 'name'], projection);
  }

  /** ACC-15/16 */
  async setAccountStatus(admin: AuthUser, id: string, suspend: boolean, reason?: string, ip?: string) {
    if (id === admin.id) throw new BadRequestException('You cannot change your own account status');
    const u = await this.userModel.findById(id);
    if (!u) throw new NotFoundException('Account not found');
    if (u.role === Role.ADMIN) throw new BadRequestException('Administrator accounts cannot be suspended here');
    if (u.status === AccountStatus.DEACTIVATED) throw new BadRequestException('Account was deactivated by its owner');

    const target = suspend ? AccountStatus.SUSPENDED : AccountStatus.ACTIVE;
    if (u.status === target) throw new BadRequestException(`Account is already ${target.toLowerCase()}`);
    u.status = target;
    u.suspendedReason = suspend ? reason : undefined;
    await u.save();
    if (suspend) await this.sessions.revokeAllForUser(id); // kicked out immediately
    await this.notifications.notify(id, {
      type: suspend ? 'ACCOUNT_SUSPENDED' : 'ACCOUNT_REACTIVATED',
      title: suspend ? 'Your account was suspended' : 'Your account was reactivated',
      message: suspend ? `Reason: ${reason ?? 'not specified'}` : 'You can log in again.',
    });

    await this.audit.log({
      actor: admin,
      action: suspend ? 'ACCOUNT_SUSPENDED' : 'ACCOUNT_REACTIVATED',
      targetType: 'user',
      targetId: id,
      details: { reason },
      ip,
    });
    return UsersService.toPublic(u);
  }

  /** ACC-07a */
  async resetPassword(admin: AuthUser, id: string, temporaryPassword: string, ip?: string) {
    const u = await this.userModel.findById(id);
    if (!u) throw new NotFoundException('Account not found');
    u.passwordHash = await hashPassword(temporaryPassword);
    u.mustChangePassword = true; // ACC-07a: must set a new password at next login
    await u.save();
    await this.sessions.revokeAllForUser(id);
    await this.audit.log({ actor: admin, action: 'PASSWORD_RESET_BY_ADMIN', targetType: 'user', targetId: id, ip });
    await this.notifications.notify(id, {
      type: 'PASSWORD_RESET',
      title: 'Your password was reset',
      message: 'An administrator reset your password. Please change it after logging in.',
    });
    return { success: true };
  }

  // ---------------- providers ----------------

  /**
   * ACC-15: deactivated providers are hidden from search & can't be booked,
   * but existing CONFIRMED bookings stay valid. Affected parties get an in-app notification.
   */
  async setProviderActive(admin: AuthUser, type: ProviderType, id: string, active: boolean, ip?: string) {
    const model = (type === ProviderType.AIRLINE ? this.airlineModel : this.hotelModel) as Model<Airline | Hotel>;
    const provider = await model.findByIdAndUpdate(id, { isActive: active }, { new: true });
    if (!provider) throw new NotFoundException(`${type} not found`);

    let affectedUserIds: Types.ObjectId[] = [];
    if (type === ProviderType.AIRLINE) {
      await this.flightModel.updateMany({ airlineId: provider._id }, { airlineActive: active });
      affectedUserIds = await this.flightBookingModel.distinct('userId', {
        'segments.airlineId': provider._id,
        status: BookingStatus.CONFIRMED,
      });
    } else {
      affectedUserIds = await this.hotelBookingModel.distinct('userId', {
        hotelId: provider._id,
        status: BookingStatus.CONFIRMED,
      });
    }

    const name = (provider as { name: string }).name;
    if (provider.moderatorId) await this.notifications.notify(provider.moderatorId, {
      type: active ? 'PROVIDER_REACTIVATED' : 'PROVIDER_DEACTIVATED',
      title: `${name} was ${active ? 'reactivated' : 'deactivated'}`,
      message: active
        ? 'Your listing is visible in search again.'
        : 'Your listing is hidden from search and cannot receive new bookings. Existing confirmed bookings remain valid.',
    });
    if (!active) {
      await this.notifications.notifyMany(affectedUserIds, {
        type: 'PROVIDER_DEACTIVATED',
        title: `${name} is temporarily unavailable`,
        message: 'Your confirmed booking remains valid.',
      });
    }

    await this.audit.log({
      actor: admin,
      action: active ? 'PROVIDER_REACTIVATED' : 'PROVIDER_DEACTIVATED',
      targetType: type,
      targetId: id,
      details: { notifiedUsers: affectedUserIds.length },
      ip,
    });
    return provider;
  }

  // ---------------- bookings ----------------

  /** ACC-17: admin can inspect every booking on the platform. */
  async listBookings(q: AdminBookingsQueryDto) {
    const base: Record<string, unknown> = {};
    if (q.status) base.status = q.status;
    if (q.userId) base.userId = new Types.ObjectId(q.userId);
    const range: Record<string, Date> = {};
    if (q.dateFrom) range.$gte = new Date(q.dateFrom);
    if (q.dateTo) range.$lte = new Date(new Date(q.dateTo).getTime() + 86_400_000 - 1); // inclusive end day
    const hasRange = Object.keys(range).length > 0;
    const flightFilter = hasRange ? { ...base, 'segments.0.departureTime': range } : base;
    const hotelFilter = hasRange ? { ...base, checkIn: range } : base;
    const sort = ['createdAt', 'totalPrice'];
    if (q.type === 'hotel') return paginate(this.hotelBookingModel, hotelFilter, q, sort);
    if (q.type === 'flight') return paginate(this.flightBookingModel, flightFilter, q, sort);
    const [flights, hotels] = await Promise.all([
      paginate(this.flightBookingModel, flightFilter, q, sort),
      paginate(this.hotelBookingModel, hotelFilter, q, sort),
    ]);
    return { flights, hotels };
  }

  // ---------------- reports & moderation ----------------

  /** GEN-09 */
  listReports(q: ReportsQueryDto) {
    return paginate(this.reportModel, q.status ? { status: q.status } : {}, q, ['createdAt']);
  }

  /** GEN-10 */
  async resolveReport(admin: AuthUser, id: string, dto: ResolveReportDto, ip?: string) {
    const report = await this.reportModel.findById(id);
    if (!report) throw new NotFoundException('Report not found');
    if (report.status !== ReportStatus.OPEN) throw new BadRequestException('Report is already resolved');

    if (dto.action === ReportStatus.CONTENT_HIDDEN) await this.hideContent(report.targetType, report.targetId);
    if (dto.action === ReportStatus.CONTENT_DELETED) await this.deleteContentInternal(report.targetType, String(report.targetId));

    report.status = dto.action;
    report.resolvedBy = new Types.ObjectId(admin.id);
    report.resolvedAt = new Date();
    report.resolutionNote = dto.note;
    await report.save();

    // Close all other open reports on the same item with the same outcome.
    await this.reportModel.updateMany(
      { targetType: report.targetType, targetId: report.targetId, status: ReportStatus.OPEN },
      { status: dto.action, resolvedBy: admin.id, resolvedAt: new Date(), resolutionNote: dto.note },
    );

    await this.audit.log({ actor: admin, action: `REPORT_${dto.action}`, targetType: report.targetType, targetId: report.targetId, details: { reportId: id, note: dto.note }, ip });
    return report;
  }

  async deleteContent(admin: AuthUser, type: string, id: string, ip?: string) {
    await this.deleteContentInternal(type, id);
    await this.audit.log({ actor: admin, action: 'CONTENT_DELETED', targetType: type, targetId: id, ip });
    return { success: true };
  }

  /** GEN-10: hide or un-hide any post, comment, review or itinerary directly (without a report). */
  async setContentHidden(admin: AuthUser, type: string, id: string, hidden: boolean, ip?: string) {
    await this.hideContent(type, new Types.ObjectId(id), hidden);
    await this.audit.log({ actor: admin, action: hidden ? 'CONTENT_HIDDEN' : 'CONTENT_UNHIDDEN', targetType: type, targetId: id, ip });
    return { success: true, type, id, hidden };
  }

  private async hideContent(type: string, id: Types.ObjectId, hidden = true) {
    const res =
      type === 'post'
        ? await this.postModel.updateOne({ _id: id }, { hidden })
        : type === 'comment'
          ? await this.commentModel.updateOne({ _id: id }, { hidden })
          : type === 'review'
            ? await this.reviewModel.updateOne({ _id: id }, { hidden })
            : type === 'itinerary'
              ? await this.itineraryModel.updateOne({ _id: id }, { hidden })
              : null;
    if (res === null) throw new BadRequestException('type must be one of post, comment, review, itinerary');
    if (!res.matchedCount) throw new NotFoundException('Content not found');
    // HTL-23: hidden reviews do not count towards the hotel's average rating
    if (type === 'review') {
      const review = await this.reviewModel.findById(id, 'hotelId').lean();
      if (review) await this.reviews.recomputeRating(review.hotelId);
    }
  }

  private async deleteContentInternal(type: string, id: string) {
    let deleted = false;
    if (type === 'post') {
      const post = await this.postModel.findByIdAndDelete(id);
      deleted = !!post;
      if (post) {
        // a deleted post takes its comments, likes and image files with it
        await Promise.all([this.commentModel.deleteMany({ postId: post._id }), this.likeModel.deleteMany({ postId: post._id })]);
        post.images?.forEach((i) => deleteImage(i.url));
      }
    } else if (type === 'comment') {
      const c = await this.commentModel.findByIdAndDelete(id);
      // BLG-09: interactionScore = likes + comments, so it drops together with commentCount
      if (c) await this.postModel.updateOne({ _id: c.postId }, { $inc: { commentCount: -1, interactionScore: -1 } });
      deleted = !!c;
    } else if (type === 'review') {
      const review = await this.reviewModel.findByIdAndDelete(id);
      deleted = !!review;
      if (review) await this.reviews.recomputeRating(review.hotelId); // HTL-23
    } else if (type === 'itinerary') {
      deleted = !!(await this.itineraryModel.findByIdAndDelete(id));
    } else {
      throw new BadRequestException('type must be one of post, comment, review, itinerary');
    }
    if (!deleted) throw new NotFoundException('Content not found');
  }
}
