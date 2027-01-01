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

interface Parsed {
  readonly count: number;
  readonly unit: IntervalUnit;
}

/** A picture asks many times for each point of a drawing, always for the same few. */
const parsed = /* @__PURE__ */ new Map<string, Parsed>();

export function parseInterval(interval: string): Parsed {
  const known = parsed.get(interval);
  if (known) {
    return known;
  }
  const match = /^([1-9]\d*)([smhDWM])$/.exec(interval);
  if (!match) {
    throw new RangeError(
      `Invalid interval: "${interval}". It has to be a whole number and s, m, h, D, W or M, such as "1h" or "1D"`,
    );
  }
  const found: Parsed = { count: Number(match[1]), unit: match[2] as IntervalUnit };
  parsed.set(interval, found);
  return found;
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
