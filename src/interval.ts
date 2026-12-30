import type { Interval, IntervalUnit } from './types.ts';

const DAY = 86_400_000;
const UNIT_MS: Record<IntervalUnit, number> = {
  s: 1000,
  m: 60_000,
  h: 3_600_000,
  D: DAY,
  W: 7 * DAY,
  M: 30 * DAY,
};

export function parseInterval(interval: string): { count: number; unit: IntervalUnit } {
  const match = /^([1-9]\d*)([smhDWM])$/.exec(interval);
  if (!match) {
    throw new RangeError(
      `Invalid interval: "${interval}". It has to be a whole number and s, m, h, D, W or M, such as "1h" or "1D"`,
    );
  }
  return { count: Number(match[1]), unit: match[2] as IntervalUnit };
}

/** Of what somebody has given or stored. A list with one interval in it is none, although it reads like a text. */
export function isInterval(value: unknown): value is Interval {
  try {
    return typeof value === 'string' && Boolean(parseInterval(value));
  } catch {
    return false;
  }
}

/** A month counts as 30 days, so use this for estimates only. */
export function intervalMs(interval: Interval): number {
  const { count, unit } = parseInterval(interval);
  return count * UNIT_MS[unit];
}

export function isCalendarInterval(interval: Interval): boolean {
  const { unit } = parseInterval(interval);
  return unit === 'D' || unit === 'W' || unit === 'M';
}
