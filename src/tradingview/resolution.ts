import { parseInterval } from '../interval.ts';
import type { Interval } from '../types.ts';

/** A foreign resolution is minutes as a bare number, or a count with S, D, W or M. */
export function toInterval(resolution: string): Interval | null {
  const match = /^([1-9]\d*)?([SDWM])?$/.exec(resolution);
  if (!match || !resolution) {
    return null;
  }
  const [, digits, unit] = match;
  const count = Number(digits ?? 1);
  if (unit) {
    return `${count}${unit === 'S' ? 's' : (unit as 'D' | 'W' | 'M')}`;
  }
  return count % 60 ? `${count}m` : `${count / 60}h`;
}

export function toResolution(interval: Interval): string {
  const { count, unit } = parseInterval(interval);
  if (unit === 'm') {
    return `${count}`;
  }
  if (unit === 'h') {
    return `${count * 60}`;
  }
  return `${count}${unit === 's' ? 'S' : unit}`;
}
