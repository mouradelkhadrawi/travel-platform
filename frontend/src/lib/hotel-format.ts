/** Small helpers for the hotel pages (dates are whole days "YYYY-MM-DD", like the backend). */

const DAY_RE = /^\d{4}-\d{2}-\d{2}/;

/** Accepts "2026-12-15" or an ISO string and returns "2026-12-15"; anything else -> undefined. */
export function day(value?: string | null): string | undefined {
  if (!value || !DAY_RE.test(value)) return undefined;
  return value.slice(0, 10);
}

/** Today in UTC as "YYYY-MM-DD" (the backend compares stay dates in UTC). */
export function todayIso() {
  return new Date().toISOString().slice(0, 10);
}

export function addDaysIso(iso: string, n: number) {
  const d = new Date(`${iso}T00:00:00Z`);
  d.setUTCDate(d.getUTCDate() + n);
  return d.toISOString().slice(0, 10);
}

export function nightsBetween(checkIn: string, checkOut: string) {
  return Math.round((Date.parse(`${checkOut}T00:00:00Z`) - Date.parse(`${checkIn}T00:00:00Z`)) / 86_400_000);
}

/** "★★★★☆" for a 1-5 star class. */
export function stars(n?: number) {
  if (!n) return '';
  return '★'.repeat(n) + '☆'.repeat(Math.max(0, 5 - n));
}

/** "4.3/5 (12 reviews)" or "No reviews yet". */
export function ratingText(avg: number, count: number) {
  if (!count) return 'No reviews yet';
  return `${avg.toFixed(1)}/5 (${count} review${count === 1 ? '' : 's'})`;
}

export function plural(n: number, word: string) {
  return `${n} ${word}${n === 1 ? '' : 's'}`;
}

/** Turns a backend error body into one readable line (validation details first). */
export function readableError(data: { message?: string; details?: unknown } | undefined, fallback: string) {
  const details = Array.isArray(data?.details) ? data!.details.filter((d): d is string => typeof d === 'string' && d.includes(' ')) : [];
  return details.length ? details.join('. ') : (data?.message ?? fallback);
}
