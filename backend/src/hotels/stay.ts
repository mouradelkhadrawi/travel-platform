import { BadRequestException } from '@nestjs/common';

const DAY_MS = 86_400_000;
export const MAX_STAY_NIGHTS = 30;

export function bad(details: string[]): never {
  throw new BadRequestException({ message: 'Validation failed', details });
}

/** "2026-12-01" -> UTC midnight Date; rejects impossible dates such as 2026-02-31. */
export function parseDay(value: string, field: string): Date {
  const d = new Date(`${value}T00:00:00.000Z`);
  if (Number.isNaN(d.getTime()) || d.toISOString().slice(0, 10) !== value) bad([`${field}: invalid date`]);
  return d;
}

export function todayUtc(): Date {
  const n = new Date();
  return new Date(Date.UTC(n.getUTCFullYear(), n.getUTCMonth(), n.getUTCDate()));
}

/** Nights = check-in ... the day before check-out. */
export function parseStay(checkInStr: string, checkOutStr: string) {
  const checkIn = parseDay(checkInStr, 'checkIn');
  const checkOut = parseDay(checkOutStr, 'checkOut');
  if (checkOut <= checkIn) bad(['checkOut must be after checkIn']);
  if (checkIn < todayUtc()) bad(['checkIn cannot be in the past']);
  const nights = Math.round((checkOut.getTime() - checkIn.getTime()) / DAY_MS);
  if (nights > MAX_STAY_NIGHTS) bad([`A stay can be at most ${MAX_STAY_NIGHTS} nights`]);
  const dates = Array.from({ length: nights }, (_, i) => new Date(checkIn.getTime() + i * DAY_MS));
  return { checkIn, checkOut, lastNight: dates[nights - 1], nights, dates };
}

export type ParsedStay = ReturnType<typeof parseStay>;

export const round2 = (n: number) => Math.round(n * 100) / 100;