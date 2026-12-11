'use client';

/**
 * Browser-side API client. Calls go to /api/* on the SAME origin; next.config.ts rewrites them to
 * the NestJS backend, so the httpOnly auth cookies are sent automatically (ACC-19: tokens are never
 * readable from JS). On a 401 it tries POST /api/auth/refresh once and repeats the request.
 */

export class ApiError extends Error {
  constructor(
    public status: number,
    message: string,
    public details?: unknown,
  ) {
    super(message);
  }

  /** Text for the form-level alert: the validation details themselves instead of just "Validation failed". */
  get text(): string {
    if (Array.isArray(this.details) && this.details.some((d) => typeof d === 'string' && d.includes(' '))) {
      return this.details.filter((d) => typeof d === 'string' && d.includes(' ')).join('. ');
    }
    return this.message;
  }

  /**
   * GEN-02: turns the backend error into { field: message } for inline field errors.
   * Validation errors come as details: ["title must be shorter than ...", ...] (field = first word);
   * business errors as details: ["fieldName"] with the text in `message`.
   */
  fieldErrors(): Record<string, string> {
    const out: Record<string, string> = {};
    if (!Array.isArray(this.details)) return out;
    for (const d of this.details) {
      if (typeof d !== 'string') continue;
      const [first] = d.split(' ');
      const raw = first.split('.').pop() as string;
      const field = raw.charAt(0).toLowerCase() + raw.slice(1); // "Password must ..." -> password
      out[field] ??= d.includes(' ') ? d : this.message;
    }
    return out;
  }
}

const NO_REFRESH = ['/api/auth/login', '/api/auth/refresh', '/api/auth/register', '/api/auth/logout'];

let refreshing: Promise<boolean> | null = null;
/** Shared so that many parallel 401s trigger only one refresh call. */
export function refreshSession(): Promise<boolean> {
  refreshing ??= fetch('/api/auth/refresh', { method: 'POST', credentials: 'same-origin' })
    .then((r) => r.ok)
    .catch(() => false)
    .finally(() => setTimeout(() => (refreshing = null), 0));
  return refreshing;
}

type Body = Record<string, unknown> | unknown[] | FormData;

export async function apiFetch<T = unknown>(path: string, opts: { method?: string; body?: Body } = {}): Promise<T> {
  const init: RequestInit = { method: opts.method ?? 'GET', credentials: 'same-origin', headers: {} };
  if (opts.body instanceof FormData) init.body = opts.body;
  else if (opts.body !== undefined) {
    init.body = JSON.stringify(opts.body);
    (init.headers as Record<string, string>)['Content-Type'] = 'application/json';
  }

  let res = await fetch(path, init);
  if (res.status === 401 && !NO_REFRESH.includes(path) && (await refreshSession())) {
    res = await fetch(path, init);
  }
  const text = await res.text();
  const data = text ? safeJson(text) : undefined;
  if (!res.ok) {
    const b = (data ?? {}) as { message?: string; details?: unknown };
    throw new ApiError(res.status, b.message ?? `Request failed (${res.status})`, b.details);
  }
  return data as T;
}

function safeJson(text: string) {
  try {
    return JSON.parse(text);
  } catch {
    return text;
  }
}

/** Builds a query string, skipping empty values. */
export function qs(params: Record<string, string | number | boolean | undefined | null>) {
  const p = new URLSearchParams();
  for (const [k, v] of Object.entries(params)) if (v !== undefined && v !== null && v !== '') p.set(k, String(v));
  const s = p.toString();
  return s ? `?${s}` : '';
}
