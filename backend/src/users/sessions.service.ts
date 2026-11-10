import { Injectable } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { InjectModel } from '@nestjs/mongoose';
import { Model, Types } from 'mongoose';
import { createHash, randomBytes } from 'crypto';
import { Session } from './schemas/user.schema';

const sha256 = (s: string) => createHash('sha256').update(s).digest('hex');

/** ACC-06: server-side sessions so refresh tokens can be revoked and idle sessions expire. */
@Injectable()
export class SessionsService {
  constructor(
    @InjectModel(Session.name) private readonly sessions: Model<Session>,
    private readonly config: ConfigService,
  ) {}

  get idleMs() {
    return this.config.get<number>('auth.idleTimeoutMinutes')! * 60_000;
  }

  /** Returns the plain refresh token (goes into the cookie) - only its hash is stored. */
  async create(userId: string, meta: { ip?: string; userAgent?: string }) {
    const refreshToken = randomBytes(48).toString('base64url');
    const s = await this.sessions.create({
      userId: new Types.ObjectId(userId),
      refreshTokenHash: sha256(refreshToken),
      lastActivityAt: new Date(),
      ...meta,
    });
    return { sessionId: s.id as string, refreshToken };
  }

  private isAlive(s: Session | null): s is Session {
    return !!s && !s.revokedAt && Date.now() - s.lastActivityAt.getTime() < this.idleMs;
  }

  /**
   * Called by the guard on every authenticated request. Returns false if the session was
   * revoked or idle for 30+ minutes. Refreshes lastActivityAt (at most once per minute to save writes).
   */
  async touch(sessionId: string): Promise<boolean> {
    const s = await this.sessions.findById(sessionId).lean();
    if (!this.isAlive(s)) return false;
    if (Date.now() - s.lastActivityAt.getTime() > 60_000) {
      await this.sessions.updateOne({ _id: sessionId }, { lastActivityAt: new Date() });
    }
    return true;
  }

  /** Rotation: every refresh issues a NEW refresh token; a stolen old one stops working. */
  async rotate(refreshToken: string) {
    const s = await this.sessions.findOne({ refreshTokenHash: sha256(refreshToken) });
    if (!this.isAlive(s)) return null;
    const next = randomBytes(48).toString('base64url');
    s.refreshTokenHash = sha256(next);
    s.lastActivityAt = new Date();
    await s.save();
    return { sessionId: s.id as string, userId: String(s.userId), refreshToken: next };
  }

  revoke(sessionId: string) {
    return this.sessions.updateOne({ _id: sessionId, revokedAt: { $exists: false } }, { revokedAt: new Date() });
  }

  /** Suspension, deactivation, admin password reset: log out everywhere. `except` keeps the current session. */
  revokeAllForUser(userId: string, except?: string) {
    const filter: Record<string, unknown> = { userId: new Types.ObjectId(userId), revokedAt: { $exists: false } };
    if (except) filter._id = { $ne: new Types.ObjectId(except) };
    return this.sessions.updateMany(filter, { revokedAt: new Date() });
  }
}
