/**
 * Flight display helpers. Times are shown as the WALL-CLOCK time at each airport (FLT-17):
 * the backend sends "2027-01-06T10:00:00+02:00", and we read the digits directly - no Date/
 * time-zone conversion in the browser, so server and client always render the same text
 * (no hydration mismatch) and Cairo 10:00 is shown as 10:00 for everyone.
 */
import { date } from './format';
import type { CabinClass, Flight } from './flight-types';
import type { ApiError } from './api';

/** "2027-01-06T10:00:00+02:00" -> "10:00" */
export function localTime(iso?: string) {
  return iso && iso.length >= 16 ? iso.slice(11, 16) : '—';
}

/** "2027-01-06T10:00:00+02:00" -> "6 Jan 2027" (the local date at the airport) */
export function localDay(iso?: string) {
  return iso ? date(iso.slice(0, 10)) : '—';
}

/** Days between the departure and arrival local dates, e.g. "+1" for an overnight flight. */
export function dayShift(f: Pick<Flight, 'departureLocal' | 'arrivalLocal'>) {
  if (!f.departureLocal || !f.arrivalLocal) return '';
  const d = Date.parse(f.arrivalLocal.slice(0, 10)) - Date.parse(f.departureLocal.slice(0, 10));
  const days = Math.round(d / 864e5);
  return days > 0 ? `+${days}` : '';
}

export function duration(minutes?: number) {
  if (!minutes && minutes !== 0) return '—';
  const h = Math.floor(minutes / 60);
  const m = minutes % 60;
  return h ? `${h}h ${m.toString().padStart(2, '0')}m` : `${m}m`;
}

export function cabinLabel(c: CabinClass | string) {
  return ({ ECONOMY: 'Economy', PREMIUM_ECONOMY: 'Premium economy', BUSINESS: 'Business', FIRST: 'First' } as Record<string, string>)[c] ?? c;
}

/** "2027-01-06T08:00:00.000Z" -> "6 Jan 2027, 08:00 UTC" (for stored UTC times without a local version) */
export function utcDateTime(iso?: string) {
  if (!iso) return '—';
  return `${date(iso)}, ${iso.slice(11, 16)} UTC`;
}

/** Badge colour per status (classes from globals.css). */
export function statusBadge(status: string) {
  const s = status.toUpperCase();
  if (['CONFIRMED', 'ACTIVE', 'SCHEDULED', 'SUCCEEDED', 'REFUNDED', 'COMPLETED'].includes(s)) return 'badge badge-green';
  if (['PENDING_PAYMENT', 'OPEN', 'PENDING', 'DEPARTED'].includes(s)) return 'badge badge-yellow';
  if (['CANCELLED', 'SUSPENDED', 'FAILED', 'EXPIRED', 'DEACTIVATED', 'CONTENT_DELETED'].includes(s)) return 'badge badge-red';
  return 'badge badge-gray';
}

/**
 * Error messages keyed by their FULL path, e.g. "passengers.1.dateOfBirth" - unlike
 * ApiError.fieldErrors(), which keeps only the last part and would mix up passenger rows.
 */
export function pathErrors(e: ApiError): Record<string, string> {
  const out: Record<string, string> = {};
  if (!Array.isArray(e.details)) return out;
  for (const d of e.details) {
    if (typeof d !== 'string') continue;
    const key = d.split(' ')[0];
    out[key] ??= d.includes(' ') ? humanize(d) : e.message;
  }
  return out;
}

/** "passengers.0.fullName should not be empty" -> "Full name should not be empty" */
function humanize(msg: string) {
  const [path, ...rest] = msg.split(' ');
  const field = path.split('.').pop() ?? path;
  const words = field.replace(/([A-Z])/g, ' $1').toLowerCase();
  return `${words.charAt(0).toUpperCase()}${words.slice(1)} ${rest.join(' ')}`;
}
