import 'server-only';
import { cookies } from 'next/headers';
import { BACKEND_URL, type ServerResult } from './server';
import { readableError } from './hotel-format';

/**
 * Like serverFetch(), but the error message also contains the backend's validation details
 * ("checkIn cannot be in the past" instead of just "Validation failed"), so search forms can show them.
 * Forwards the cookies (calls cookies(), so render it inside <Suspense>).
 */
export async function hotelFetch<T>(path: string): Promise<ServerResult<T>> {
  const cookie = (await cookies())
    .getAll()
    .map((c) => `${c.name}=${encodeURIComponent(c.value)}`)
    .join('; ');
  try {
    const res = await fetch(`${BACKEND_URL}${path}`, { headers: cookie ? { cookie } : {}, cache: 'no-store' });
    const data = await res.json().catch(() => ({}));
    if (!res.ok) return { ok: false, status: res.status, message: readableError(data, `Request failed (${res.status})`) };
    return { ok: true, data: data as T };
  } catch {
    return { ok: false, status: 503, message: 'The server is not reachable right now. Please try again later.' };
  }
}
