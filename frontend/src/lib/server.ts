import 'server-only';
import { cookies } from 'next/headers';

/**
 * Server-side fetch for Server Components (dynamic SSR pages). Talks to the backend directly
 * (BACKEND_URL) and forwards the user's cookies so the backend knows who is asking.
 * Calling cookies() makes the component dynamic, so always render it inside <Suspense>.
 */
export const BACKEND_URL = process.env.BACKEND_URL ?? 'http://localhost:3000';

export type ServerResult<T> = { ok: true; data: T } | { ok: false; status: number; message: string };

export async function serverFetch<T>(path: string): Promise<ServerResult<T>> {
  const cookieHeader = (await cookies())
    .getAll()
    .map((c) => `${c.name}=${encodeURIComponent(c.value)}`)
    .join('; ');
  return backendGet<T>(path, cookieHeader);
}

/** Anonymous GET (no cookies) - safe to call inside 'use cache' functions for public ISR pages. */
export function publicFetch<T>(path: string): Promise<ServerResult<T>> {
  return backendGet<T>(path);
}

async function backendGet<T>(path: string, cookie?: string): Promise<ServerResult<T>> {
  try {
    const res = await fetch(`${BACKEND_URL}${path}`, { headers: cookie ? { cookie } : {}, cache: 'no-store' });
    const data = await res.json().catch(() => ({}));
    if (!res.ok) return { ok: false, status: res.status, message: data?.message ?? `Request failed (${res.status})` };
    return { ok: true, data: data as T };
  } catch {
    return { ok: false, status: 503, message: 'The server is not reachable right now. Please try again later.' };
  }
}
