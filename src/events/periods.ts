import { intervalMs, isCalendarInterval, parseInterval } from '../interval.ts';
import type { Interval, SymbolInfo } from '../types.ts';
import { countFirst } from '../time/count.ts';
import { checkHours, readHours } from '../time/hours.ts';
import { endOf, startOf } from '../time/periods.ts';
import { dayAt, sessionsOf, type Sessions } from '../time/sessions.ts';

const DAY = 86_400_000;

export interface When {
  /** An instant in Unix milliseconds, or midnight UTC of a trading day. */
  readonly time: number;
  readonly isDay: boolean;
}

/**
 * The bar that something belongs to. 'gap': no bar has it, and this is the next one. 'first': the first loaded bar of its day, and the day can
 * have older ones. Without a bar it is older than all of them, or later.
 */
export type Place = { readonly index: number; readonly by: 'period' | 'gap' | 'first' } | 'older' | 'later';

export type Market = Pick<SymbolInfo, 'timezone' | 'hours'>;

/** The sessions of a symbol. Null: nobody has told them, or they cannot be read. */
export const sessionsIn = ({ timezone, hours }: Market): Sessions | null =>
  hours === undefined || checkHours(hours) ? null : sessionsOf(readHours(hours), timezone);

const around = (sessions: Sessions, time: number) => {
  const day = dayAt(time, sessions.timezone);
  return [day, day - DAY, day + DAY].flatMap((each) => sessions.on(each));
};

/** The trading day of an instant, midnight UTC. A Sunday evening can belong to Monday. Outside of all sessions it is the date at the exchange. */
export function tradingDay(time: number, timezone: string, sessions: Sessions | null): number {
  const own = sessions && around(sessions, time).find(({ start, end }) => start <= time && time < end);
  return own ? own.day : dayAt(time, timezone);
}

export interface LoadedBars {
  readonly bars: readonly { readonly time: number }[];
  readonly interval: Interval;
  /** There are no older ones. */
  readonly complete: boolean;
}

/** Says for each time which bar has it. Never one that only stands near it. */
export function placeIn(
  { bars, interval, complete }: LoadedBars,
  { timezone }: Market,
  sessions: Sessions | null,
): (when: When) => Place {
  const last = bars.length - 1;
  const length = intervalMs(interval);
  const { count, unit } = parseInterval(interval);
  const isDated = isCalendarInterval(interval);
  const begins =
    unit === 'W' || unit === 'M' ? (i: number) => startOf(bars[i]!.time, interval) : (i: number) => bars[i]!.time;
  const dayOf = (time: number) => tradingDay(time, timezone, sessions);

  /** Exclusive. */
  const ends = (i: number): number => {
    const start = begins(i);
    const next = i < last ? begins(i + 1) : Infinity;
    // Only the exchange knows over which weekend it has counted several days, so such a bar ends when the next one begins.
    if (unit === 'D' && count > 1 && i < last) return next;
    const end = Math.min(next, unit === 'M' ? endOf(bars[i]!.time, interval) : start + length);
    if (isDated || !sessions) return end;
    const closes = around(sessions, start)
      .filter((each) => each.start < end && each.end > start)
      .map((each) => each.end);
    return closes.length ? Math.min(end, Math.max(...closes)) : end;
  };

  const within = (time: number): Place => {
    const index = countFirst(bars.length, (i) => begins(i) <= time) - 1;
    if (index < 0) return 'older';
    if (time < ends(index)) return { index, by: 'period' };
    return index < last ? { index: index + 1, by: 'gap' } : 'later';
  };

  return ({ time, isDay }) => {
    if (last < 0) return 'later';
    if (isDated) return within(isDay ? time : dayOf(time));
    if (!isDay) return within(time);
    const index = countFirst(bars.length, (i) => dayOf(bars[i]!.time) < time);
    if (index > last) return 'later';
    if (dayOf(bars[index]!.time) === time) return { index, by: index || complete ? 'period' : 'first' };
    return index ? { index, by: 'gap' } : 'older';
  };
}
