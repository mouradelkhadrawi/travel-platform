import { randomInt } from 'crypto';

// No 0/O/1/I to avoid confusion when read aloud or typed.
const ALPHABET = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';

/** Booking reference like "FL-7K3Q9X". Uniqueness is guaranteed by the unique index; retry on collision. */
export function referenceCode(prefix: string, length = 6) {
  let s = '';
  for (let i = 0; i < length; i++) s += ALPHABET[randomInt(ALPHABET.length)];
  return `${prefix}-${s}`;
}
