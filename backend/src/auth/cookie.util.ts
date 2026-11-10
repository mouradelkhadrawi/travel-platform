import { CookieOptions, Response } from 'express';

export const ACCESS_COOKIE = 'access_token';
export const REFRESH_COOKIE = 'refresh_token';

/**
 * ACC-19: tokens only in httpOnly, Secure, SameSite cookies (never JS-accessible storage).
 * httpOnly: browser JS can't read it (XSS-safe) | sameSite: CSRF protection | secure: HTTPS only.
 * In local development (http://localhost) `secure` must be false or the browser drops the cookie.
 */
function base(path = '/'): CookieOptions {
  const prod = process.env.NODE_ENV === 'production';
  return { httpOnly: true, secure: prod, sameSite: prod ? 'none' : 'lax', path };
}

// The refresh cookie is only ever sent to /api/auth/* - smaller attack surface.
const REFRESH_PATH = '/api/auth';

export function setAuthCookies(res: Response, access: { token: string; maxAgeMs: number }, refresh?: { token: string; maxAgeMs: number }) {
  res.cookie(ACCESS_COOKIE, access.token, { ...base(), maxAge: access.maxAgeMs });
  if (refresh) res.cookie(REFRESH_COOKIE, refresh.token, { ...base(REFRESH_PATH), maxAge: refresh.maxAgeMs });
}

export function clearAuthCookies(res: Response) {
  res.clearCookie(ACCESS_COOKIE, base());
  res.clearCookie(REFRESH_COOKIE, base(REFRESH_PATH));
}
