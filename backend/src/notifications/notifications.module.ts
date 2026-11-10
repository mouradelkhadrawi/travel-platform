import {
  Controller,
  Get,
  Global,
  Injectable,
  Module,
  NotFoundException,
  Param,
  Patch,
  Query,
} from '@nestjs/common';
import { InjectModel, MongooseModule } from '@nestjs/mongoose';
import { ApiCookieAuth, ApiOperation, ApiTags } from '@nestjs/swagger';
import { Model, Types } from 'mongoose';
import { Notification, NotificationSchema } from './schemas/notification.schema';
import { AuthUser, CurrentUser } from '../common/decorators';
import { PaginationQueryDto } from '../common/dto/pagination.dto';
import { paginate } from '../common/utils/paginate';
import { ParseObjectIdPipe } from '../common/pipes/parse-object-id.pipe';

export interface NotifyInput {
  type: string;
  title: string;
  message: string;
  link?: string;
}

@Injectable()
export class NotificationsService {
  constructor(@InjectModel(Notification.name) private readonly model: Model<Notification>) {}

  /** Call from any service: notifications.notify(userId, {...}) */
  notify(userId: string | Types.ObjectId, n: NotifyInput) {
    return this.model.create({ userId: new Types.ObjectId(String(userId)), ...n });
  }

  /** Fan-out, e.g. all passengers of a cancelled flight. */
  async notifyMany(userIds: (string | Types.ObjectId)[], n: NotifyInput) {
    const unique = [...new Set(userIds.map(String))];
    if (unique.length) await this.model.insertMany(unique.map((id) => ({ userId: new Types.ObjectId(id), ...n })));
  }

  list(userId: string, q: PaginationQueryDto) {
    return paginate(this.model, { userId: new Types.ObjectId(userId) }, q, ['createdAt']);
  }

  unreadCount(userId: string) {
    return this.model.countDocuments({ userId: new Types.ObjectId(userId), read: false });
  }

  async markRead(userId: string, id: string) {
    const n = await this.model.findOneAndUpdate(
      { _id: id, userId: new Types.ObjectId(userId) }, // ownership check
      { read: true },
      { new: true },
    );
    if (!n) throw new NotFoundException('Notification not found');
    return n;
  }

  markAllRead(userId: string) {
    return this.model.updateMany({ userId: new Types.ObjectId(userId), read: false }, { read: true });
  }
}

@ApiTags('Notifications')
@ApiCookieAuth()
@Controller('notifications')
export class NotificationsController {
  constructor(private readonly service: NotificationsService) {}

  @Get()
  @ApiOperation({ summary: 'My notifications (paginated, newest first)' })
  list(@CurrentUser() user: AuthUser, @Query() q: PaginationQueryDto) {
    return this.service.list(user.id, q);
  }

  @Get('unread-count')
  async unread(@CurrentUser() user: AuthUser) {
    return { count: await this.service.unreadCount(user.id) };
  }

  @Patch('read-all')
  async readAll(@CurrentUser() user: AuthUser) {
    await this.service.markAllRead(user.id);
    return { success: true };
  }

  @Patch(':id/read')
  read(@CurrentUser() user: AuthUser, @Param('id', ParseObjectIdPipe) id: string) {
    return this.service.markRead(user.id, id);
  }
}

@Global()
@Module({
  imports: [MongooseModule.forFeature([{ name: Notification.name, schema: NotificationSchema }])],
  controllers: [NotificationsController],
  providers: [NotificationsService],
  exports: [NotificationsService],
})
export class NotificationsModule {}
