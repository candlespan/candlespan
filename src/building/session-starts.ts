import { intervalMs } from '../interval.ts';
import { toZoned } from '../scale/time-zone.ts';
import type { Interval } from '../types.ts';
import type { SessionCalendar } from './calendar.ts';

/** Times that every source bar has to divide, so that none reaches over the start of a session. */
export const sessionStarts = ({ starts, timezone }: SessionCalendar): readonly number[] => [
  ...starts,
  ...utcOffsets(timezone),
];

/** Datafeeds count bars on the clock as often as from the start of the session. An hour bar at 09:00 cannot be split when the session starts at 09:30. */
export const divides = (source: Interval, times: readonly number[]): boolean =>
  times.every((time) => time % intervalMs(source) === 0);

/**
 * In winter and in summer. A vendor may count its bars in UTC. If a source divides these too, its bars open at the same
 * times as if it was counted on the exchange clock, and none reaches over the border of a built bar.
 */
function utcOffsets(timezone: string): number[] {
  const year = new Date().getUTCFullYear();
  try {
    return [0, 6].map((month) => Date.UTC(year, month)).map((time) => toZoned(time, timezone) - time);
  } catch {
    return []; // the loader reports an unknown timezone
  }
}
