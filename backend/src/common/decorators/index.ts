import { createParamDecorator, ExecutionContext, SetMetadata } from '@nestjs/common';
import { Role } from '../enums';

export const IS_PUBLIC_KEY = 'isPublic';
/** Marks a route as reachable by guests (no login). A logged-in user is still attached if a valid cookie is sent. */
export const Public = () => SetMetadata(IS_PUBLIC_KEY, true);

export const ROLES_KEY = 'roles';
/** Restricts a route to the listed roles. Example: @Roles(Role.ADMIN) */
export const Roles = (...roles: Role[]) => SetMetadata(ROLES_KEY, roles);

export const ALLOW_PENDING_PASSWORD_KEY = 'allowPendingPassword';
/**
 * ACC-07a / ACC-13: an account with a temporary password may ONLY call routes marked with this
 * (change-password, me, logout, refresh). Everything else answers 403 PASSWORD_CHANGE_REQUIRED.
 */
export const AllowPendingPasswordChange = () => SetMetadata(ALLOW_PENDING_PASSWORD_KEY, true);

/** Shape of the authenticated user attached to the request by JwtAuthGuard. */
export interface AuthUser {
  id: string;
  email: string;
  role: Role;
  providerId?: string; // the ONE airline/hotel a moderator manages
  sessionId: string;
}

/** Injects the authenticated user (or undefined on public routes for guests). */
export const CurrentUser = createParamDecorator(
  (_data: unknown, ctx: ExecutionContext): AuthUser | undefined => ctx.switchToHttp().getRequest().user,
);
