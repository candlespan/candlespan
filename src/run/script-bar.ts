import type { ScriptBar } from '../script/sdk.ts';
import type { BarCalendar } from './calendar.ts';

export type { ScriptBar };

/** Frozen. */
export function scriptBar(
  time: number,
  open: number,
  high: number,
  low: number,
  close: number,
  volume: number,
  closed: boolean,
  calendar: BarCalendar,
): ScriptBar {
  const median = (high + low) / 2;
  const typical = (high + low + close) / 3;
  const mean = (open + high + low + close) / 4;
  return Object.freeze({ time, open, high, low, close, volume, median, typical, mean, closed, ...calendar });
}
