import { Global, Injectable, Module } from '@nestjs/common';
import { InjectModel, MongooseModule } from '@nestjs/mongoose';
import { Model, Types } from 'mongoose';
import { AuditLog, AuditLogSchema } from './schemas/audit-log.schema';
import { AuthUser } from '../common/decorators';
import { PaginationQueryDto } from '../common/dto/pagination.dto';
import { paginate } from '../common/utils/paginate';

export interface AuditEntry {
  actor?: AuthUser;
  action: string;
  targetType: string;
  targetId?: string | Types.ObjectId;
  details?: Record<string, unknown>;
  ip?: string;
}

@Injectable()
export class AuditService {
  constructor(@InjectModel(AuditLog.name) private readonly model: Model<AuditLog>) {}

  /** Call this from any service after an important action. */
  async log(e: AuditEntry) {
    await this.model.create({
      actorId: e.actor ? new Types.ObjectId(e.actor.id) : undefined,
      actorRole: e.actor?.role ?? 'SYSTEM',
      action: e.action,
      targetType: e.targetType,
      targetId: e.targetId ? new Types.ObjectId(String(e.targetId)) : undefined,
      details: e.details,
      ip: e.ip,
    });
  }

  list(q: PaginationQueryDto & { action?: string; actorId?: string }) {
    const filter: Record<string, unknown> = {};
    if (q.action) filter.action = q.action;
    if (q.actorId) filter.actorId = new Types.ObjectId(q.actorId);
    return paginate(this.model, filter, q, ['createdAt']);
  }
}

/** Global so every module can inject AuditService without importing this module. */
@Global()
@Module({
  imports: [MongooseModule.forFeature([{ name: AuditLog.name, schema: AuditLogSchema }])],
  providers: [AuditService],
  exports: [AuditService],
})
export class AuditModule {}
