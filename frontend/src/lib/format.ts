/** Small display helpers shared by every page. */

export function money(amount: number | null | undefined, currency?: string) {
  if (amount === null || amount === undefined) return '—';
  try {
    return new Intl.NumberFormat('en-US', { style: 'currency', currency: currency || 'USD' }).format(amount);
  } catch {
    return `${amount.toFixed(2)} ${currency ?? ''}`.trim();
  }
}

/** "2026-12-24" or an ISO string -> "24 Dec 2026" (UTC, so dates never shift by a day). */
export function date(value?: string | null) {
  if (!value) return '—';
  const d = new Date(value.length === 10 ? `${value}T00:00:00Z` : value);
  if (Number.isNaN(d.getTime())) return value;
  return d.toLocaleDateString('en-GB', { day: 'numeric', month: 'short', year: 'numeric', timeZone: 'UTC' });
}

export function label(value: string) {
  return value
    .toLowerCase()
    .split('_')
    .map((w) => w[0]?.toUpperCase() + w.slice(1))
    .join(' ');
}

/** Hotel and flight prices are stored in the platform currency (PAY-04, backend PLATFORM_CURRENCY). */
export const PLATFORM_CURRENCY = process.env.NEXT_PUBLIC_PLATFORM_CURRENCY ?? 'USD';
