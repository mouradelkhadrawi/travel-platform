import { BadRequestException, ForbiddenException, Injectable, UnauthorizedException } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { JwtService } from '@nestjs/jwt';
import { UsersService } from '../users/users.service';
import { ChangePasswordDto, LoginDto, RegisterDto } from './dto/auth.dto';
import { hashPassword, verifyPassword } from './password.util';
import { AccountStatus } from '../common/enums';
import { UserDocument } from '../users/schemas/user.schema';
import { SessionsService } from '../users/sessions.service';

export interface AccessPayload {
  sub: string; // user id
  sid: string; // session id
  role: string;
}

export interface ClientMeta {
  ip?: string;
  userAgent?: string;
}

@Injectable()
export class AuthService {
  constructor(
    private readonly users: UsersService,
    private readonly jwt: JwtService,
    private readonly sessions: SessionsService,
    private readonly config: ConfigService,
  ) {}

  get accessMs() {
    return this.config.get<number>('auth.accessTokenMinutes')! * 60_000;
  }
  get refreshMs() {
    return this.sessions.idleMs; // the refresh cookie itself dies with the idle window
  }

  /** ACC-01 */
  async register(dto: RegisterDto) {
    const user = await this.users.create({ ...dto, termsAcceptedAt: new Date() }); // role is always USER here
    return UsersService.toPublic(user);
  }

  /** ACC-04 + ACC-05 (lockout) */
  async login(dto: LoginDto, meta: ClientMeta) {
    const user = await this.users.findByEmailWithSecrets(dto.email);
    // ACC-04: generic message so attackers can't discover which emails are registered.
    const invalid = new UnauthorizedException('Invalid email or password');
    if (!user) throw invalid;

    if (user.lockUntil && user.lockUntil > new Date()) {
      const mins = Math.ceil((user.lockUntil.getTime() - Date.now()) / 60_000);
      throw new ForbiddenException(`Account locked after too many failed attempts. Try again in ${mins} minute(s).`);
    }

    if (!(await verifyPassword(dto.password, user.passwordHash))) {
      await this.registerFailedAttempt(user);
      throw invalid;
    }

    if (user.status === AccountStatus.SUSPENDED) throw new ForbiddenException('Account suspended');
    if (user.status === AccountStatus.DEACTIVATED) throw new UnauthorizedException('Invalid email or password');

    user.failedLoginAttempts = 0; // ACC-05: success resets the counter
    user.lockUntil = undefined;
    user.lastLoginAt = new Date();
    await user.save();

    const { sessionId, refreshToken } = await this.sessions.create(String(user._id), meta);
    return {
      accessToken: await this.signAccess(user, sessionId),
      refreshToken,
      user: UsersService.toPublic(user),
    };
  }

  private async registerFailedAttempt(user: UserDocument) {
    const max = this.config.get<number>('auth.maxFailedLogins')!;
    user.failedLoginAttempts = (user.failedLoginAttempts ?? 0) + 1;
    if (user.failedLoginAttempts >= max) {
      user.lockUntil = new Date(Date.now() + this.config.get<number>('auth.lockoutMinutes')! * 60_000);
      user.failedLoginAttempts = 0;
    }
    await user.save();
  }

  signAccess(user: { _id: unknown; role: string }, sessionId: string) {
    const payload: AccessPayload = { sub: String(user._id), sid: sessionId, role: user.role };
    return this.jwt.signAsync(payload, { expiresIn: Math.floor(this.accessMs / 1000) });
  }

  /** New access token + rotated refresh token, as long as the session isn't revoked or idle. */
  async refresh(refreshToken?: string) {
    if (!refreshToken) throw new UnauthorizedException('Not logged in');
    const rotated = await this.sessions.rotate(refreshToken);
    if (!rotated) throw new UnauthorizedException('Session expired, please log in again');
    const user = await this.users.findById(rotated.userId);
    if (!user || user.status !== AccountStatus.ACTIVE) {
      await this.sessions.revoke(rotated.sessionId);
      throw new UnauthorizedException('Session is no longer valid');
    }
    return { accessToken: await this.signAccess(user, rotated.sessionId), refreshToken: rotated.refreshToken };
  }

  /** ACC-06: revokes this session's refresh token on the server. */
  logout(sessionId: string) {
    return this.sessions.revoke(sessionId);
  }

  /** ACC-08 (also completes ACC-07a/ACC-13 temporary password flow) */
  async changePassword(userId: string, sessionId: string, dto: ChangePasswordDto) {
    const u = await this.users.findById(userId).select('+passwordHash');
    if (!u) throw new UnauthorizedException();
    if (!(await verifyPassword(dto.currentPassword, u.passwordHash))) {
      throw new BadRequestException({ message: 'Current password is incorrect', details: ['currentPassword'] });
    }
    if (dto.currentPassword === dto.newPassword) {
      throw new BadRequestException({ message: 'New password must be different from the current one', details: ['newPassword'] });
    }
    u.passwordHash = await hashPassword(dto.newPassword);
    u.mustChangePassword = false;
    await u.save();
    await this.sessions.revokeAllForUser(userId, sessionId); // log out other devices, keep this one
  }
}
