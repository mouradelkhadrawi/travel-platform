import { BadRequestException } from '@nestjs/common';
import { DateTime } from 'luxon';

/**
 * Airport time-zone handling (FLT-03, GEN-06).
 * RULE: the DB stores UTC only. Convert at the edges:
 *   input  "2026-12-20T14:30" + "Africa/Cairo" -> UTC Date
 *   output UTC Date + "Asia/Dubai"             -> "2026-12-20T19:45+04:00"
 */
export function localToUtc(local: string, zone: string): Date {
  const dt = DateTime.fromISO(local, { zone });
  if (!dt.isValid) throw new BadRequestException(`Invalid local time "${local}" for ${zone}`);
  // Times skipped by a daylight-saving jump (e.g. 02:30 on change night) shift silently in luxon - reject them.
  if (dt.toFormat("yyyy-MM-dd'T'HH:mm") !== local) {
    throw new BadRequestException(`"${local}" does not exist in ${zone} (daylight-saving change)`);
  }
  return dt.toUTC().toJSDate();
}

export function utcToLocalIso(date: Date, zone: string): string {
  return DateTime.fromJSDate(date, { zone: 'utc' }).setZone(zone).toISO({ suppressMilliseconds: true })!;
}

/** "YYYY-MM-DD" of a UTC instant in a zone. */
export function localDate(date: Date, zone: string): string {
  return DateTime.fromJSDate(date, { zone: 'utc' }).setZone(zone).toISODate()!;
}

/** Age in whole years on a given date (FLT-12b passenger types). */
export function ageOn(dateOfBirth: Date, on: Date): number {
  return Math.floor(DateTime.fromJSDate(on).diff(DateTime.fromJSDate(dateOfBirth), 'years').years);
}
