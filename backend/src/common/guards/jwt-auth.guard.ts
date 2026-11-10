import { CanActivate, ExecutionContext, ForbiddenException, Injectable, UnauthorizedException } from '@nestjs/common';
import { Reflector } from '@nestjs/core';
import { JwtService } from '@nestjs/jwt';
import { InjectModel } from '@nestjs/mongoose';
import { Model } from 'mongoose';
import { Request } from 'express';
import { ALLOW_PENDING_PASSWORD_KEY, AuthUser, IS_PUBLIC_KEY } from '../decorators';
import { AccountStatus } from '../enums';
import { User } from '../../users/schemas/user.schema';
import { ACCESS_COOKIE } from '../../auth/cookie.util';
import { SessionsService } from '../../users/sessions.service';
import type { AccessPayload } from '../../auth/auth.service';

/**
 * Registered GLOBALLY in AppModule: every route needs a login unless marked @Public().
 * (Safer default: forgetting a decorator locks a route instead of exposing it.)
 *
 * Per request it checks: valid access JWT -> live session (not revoked, not idle 30 min)
 * -> account still ACTIVE -> temporary password changed. So logout, suspension and
 * deactivation take effect IMMEDIATELY, not when the token expires.
 */
@Injectable()
export class JwtAuthGuard implements CanActivate {
  constructor(
    private readonly reflector: Reflector,
    private readonly jwt: JwtService,
    private readonly sessions: SessionsService,
    @InjectModel(User.name) private readonly userModel: Model<User>,
  ) {}

  private meta<T>(key: string, ctx: ExecutionContext) {
    return this.reflector.getAllAndOverride<T>(key, [ctx.getHandler(), ctx.getClass()]);
  }

  async canActivate(ctx: ExecutionContext): Promise<boolean> {
    const isPublic = this.meta<boolean>(IS_PUBLIC_KEY, ctx);
    const req = ctx.switchToHttp().getRequest<Request & { user?: AuthUser }>();
    const token: string | undefined = req.cookies?.[ACCESS_COOKIE];

    if (!token) {
      if (isPublic) return true;
      throw new UnauthorizedException('Not logged in');
    }

    let user: AuthUser & { mustChangePassword: boolean };
    try {
      user = await this.resolveUser(token);
    } catch (e) {
      if (isPublic) return true; // a guest with a stale cookie can still browse public pages
      throw e;
    }

    if (user.mustChangePassword && !this.meta<boolean>(ALLOW_PENDING_PASSWORD_KEY, ctx) && !isPublic) {
      throw new ForbiddenException({ message: 'You must change your temporary password first', details: 'PASSWORD_CHANGE_REQUIRED' });
    }
    const { mustChangePassword: _m, ...authUser } = user;
    req.user = authUser;
    return true;
  }

  private async resolveUser(token: string) {
    let payload: AccessPayload;
    try {
      payload = await this.jwt.verifyAsync<AccessPayload>(token);
    } catch {
      throw new UnauthorizedException('Access token expired - call POST /api/auth/refresh');
    }
    if (!(await this.sessions.touch(payload.sid))) {
      throw new UnauthorizedException('Session expired, please log in again');
    }
    const user = await this.userModel.findById(payload.sub).lean();
    if (!user) throw new UnauthorizedException('Session is no longer valid');
    if (user.status !== AccountStatus.ACTIVE) throw new UnauthorizedException(`Account is ${user.status.toLowerCase()}`);
    return {
      id: String(user._id),
      email: user.email,
      role: user.role,
      providerId: user.assignment?.providerId ? String(user.assignment.providerId) : undefined,
      sessionId: payload.sid,
      mustChangePassword: user.mustChangePassword,
    };
  }
}
