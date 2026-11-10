import { CanActivate, ExecutionContext, ForbiddenException, Injectable } from '@nestjs/common';
import { Reflector } from '@nestjs/core';
import { AuthUser, ROLES_KEY } from '../decorators';
import { Role } from '../enums';

/** Global, runs after JwtAuthGuard. Only acts on routes with @Roles(...). */
@Injectable()
export class RolesGuard implements CanActivate {
  constructor(private readonly reflector: Reflector) {}

  canActivate(ctx: ExecutionContext): boolean {
    const roles = this.reflector.getAllAndOverride<Role[]>(ROLES_KEY, [ctx.getHandler(), ctx.getClass()]);
    if (!roles?.length) return true;
    const user: AuthUser | undefined = ctx.switchToHttp().getRequest().user;
    if (!user) throw new ForbiddenException('Login required');
    if (!roles.includes(user.role)) throw new ForbiddenException('You do not have permission for this action');
    return true;
  }
}

/**
 * Ownership helper for moderators: call inside services.
 * Example: assertOwnsProvider(user, hotelId) before editing a hotel.
 */
export function assertOwnsProvider(user: AuthUser, providerId: string) {
  if (user.role === Role.ADMIN) return;
  if (!user.providerId || user.providerId !== String(providerId)) {
    throw new ForbiddenException('You can only manage your assigned provider');
  }
}

/** Ownership helper for user-owned resources (bookings, itineraries, posts...). */
export function assertOwner(user: AuthUser, ownerId: unknown, allowAdmin = true) {
  if (allowAdmin && user.role === Role.ADMIN) return;
  if (String(ownerId) !== user.id) throw new ForbiddenException('You do not have access to this resource');
}
