/**
 * FLT-09 / HTL-10 tier selection: the tier with the highest threshold not exceeding the
 * days remaining; no tier applies -> 0%.
 */
export interface Tier {
  minDaysBefore: number;
  refundPercent: number;
}

const DAY_MS = 86_400_000;

/** Whole days remaining until `start` (floored). 1.9 days left -> 1. */
export function daysUntil(start: Date, now = new Date()): number {
  return Math.floor((start.getTime() - now.getTime()) / DAY_MS);
}

export function refundPercentFor(tiers: Tier[], daysRemaining: number): { percent: number; tier?: Tier } {
  const tier = [...tiers]
    .filter((t) => t.minDaysBefore <= daysRemaining)
    .sort((a, b) => b.minDaysBefore - a.minDaysBefore)[0];
  return { percent: tier?.refundPercent ?? 0, tier };
}

/** Money is rounded to 2 decimals everywhere to avoid floating-point cents. */
export const money = (n: number) => Math.round(n * 100) / 100;
