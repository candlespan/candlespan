// Where the trading days begin among the bars.
import { intervalMs, isCalendarInterval } from '../interval.ts';
import { readHours } from '../time/hours.ts';
import { dayAt, sessionsOf } from '../time/sessions.ts';
import type { Bar } from '../types.ts';
import type { About } from './define.ts';
import type { Memory } from './memory.ts';

const DAY = 86_400_000;
/** A market that is closed for longer than this has no next session. */
const DAYS_AHEAD = 370;

/** When the next trading day opens, from `time` on. Without hours each day of the exchange opens at midnight. */
function openings({ symbol: { hours, timezone } }: About): (time: number) => number {
  const { on } = sessionsOf(readHours(hours ?? '24/7'), timezone);
  return (time) => {
    const today = dayAt(time, timezone);
    // The first session of a day can begin the evening before.
    for (let day = today - DAY; day <= today + DAYS_AHEAD * DAY; day += DAY) {
      const first = on(day)[0];
      if (first && first.start >= time) {
        return first.start;
      }
    }
    return Infinity;
  };
}

/** The bars of the longest trading day. */
export function barsOfDay({ symbol: { hours }, interval }: About): number {
  if (isCalendarInterval(interval)) {
    return 0;
  }
  const { week } = readHours(hours ?? '24/7');
  const lengths = [...week.values()].map((sessions) =>
    sessions.length ? sessions.at(-1)!.end - sessions[0]!.start : 0,
  );
  return Math.ceil(Math.max(...lengths) / intervalMs(interval));
}

/** The bars that the longest trading day has with trading in them: a break has none, and they begin anew behind it. */
export function tradedBarsOfDay({ symbol: { hours }, interval }: About): number {
  const { week } = readHours(hours ?? '24/7');
  const length = intervalMs(interval);
  const counts = [...week.values()].map((sessions) =>
    // Rounded, because 09:31 is no whole number of milliseconds there.
    sessions.reduce((sum, { start, end }) => sum + Math.ceil(Math.round(end - start) / length), 0),
  );
  return Math.max(...counts);
}

/** Whether a trading day begins with this bar, by bar. From `1D` on each bar has its own. */
export function beginningsOfDays(memory: Memory, bars: readonly Bar[], about: About): boolean[] {
  if (isCalendarInterval(about.interval)) {
    return bars.map(() => true);
  }
  const length = intervalMs(about.interval);
  const nextFrom = openings(about);
  const own = memory.keep({ next: null as number | null });
  return bars.map(({ time }) => {
    own.next ??= nextFrom(time);
    // An hour from 9:00 on has the opening at 9:30 in it.
    if (time + length <= own.next) {
      return false;
    }
    own.next = nextFrom(time + length);
    return true;
  });
}
