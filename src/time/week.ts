import { intervalMs } from '../interval.ts';
import { fromZoned, toZoned } from '../scale/time-zone.ts';
import type { Interval } from '../types.ts';
import { countFirst } from './count.ts';

type Timed = { readonly time: number };

/** The places after the last bar, counted from 1. */
export interface Ahead {
  timeOf(later: number): number;
  /** How many of them begin until this time. */
  until(time: number): number;
}

const HOUR = 3_600_000;
const WEEK = 7 * 24 * HOUR;
/** So many weeks are looked at, so that a holiday in one of them closes no day. */
const WEEKS = 4;

interface Usual {
  readonly zone: string;
  /** So many whole weeks were looked at. */
  readonly weeks: number;
  /** In milliseconds from the start of a week on the clock of `zone`, with the number of weeks that have a bar there. */
  readonly found: ReadonlyMap<number, number>;
  /** At so many times of a day. */
  readonly times: number;
}

function lookAt(bars: readonly Timed[], zone: string): Usual {
  const end = toZoned(bars.at(-1)!.time, zone);
  const weeks = Math.min(WEEKS, Math.floor((end - toZoned(bars[0]!.time, zone)) / WEEK));
  const found = new Map<number, number>();
  for (let i = bars.length - 1; i >= 0; i--) {
    const time = toZoned(bars[i]!.time, zone);
    if (time <= end - weeks * WEEK) {
      break;
    }
    const start = time % WEEK;
    found.set(start, (found.get(start) ?? 0) + 1);
  }
  return { zone, weeks, found, times: new Set([...found.keys()].map((start) => start % (WEEK / 7))).size };
}

/** So many times more. In a market with few trades some are missing by chance, so one or two more prove nothing. */
const CLEARLY = 1.05;

/**
 * When bars begin in a week. No starts: less than a week is loaded, or the bars are longer than a day. The bars of some markets follow UTC and
 * not the clock of the exchange. That shows when the clocks change: from then on they begin at more times of a day at the exchange than in UTC.
 * shortcut: bars of an hour or less begin at the same times on both, so those with a weekend of UTC are an hour off for some weeks. Take the
 * trading hours of the symbol once it has some.
 */
function learn(bars: readonly Timed[], interval: Interval, zone: string) {
  if (intervalMs(interval) > WEEK / 7) {
    return { zone, starts: [] };
  }
  const own = lookAt(bars, zone);
  // Without a change of the clocks both looks find the same number of times. This runs with every new bar, so the second one is left out then.
  const last = bars.at(-1)!.time;
  const offsetAt = (time: number) => toZoned(time, zone) - time;
  // Bars of an hour or less say nothing about it either, and where many are missing they would say it by chance.
  const isAlike = intervalMs(interval) <= HOUR || offsetAt(last) === offsetAt(last - WEEKS * WEEK);
  const utc = isAlike ? own : lookAt(bars, 'UTC');
  const isUtc = utc.weeks > 0 && own.times > utc.times * CLEARLY;
  const { weeks, found, zone: followed } = isUtc ? utc : own;
  const starts = [...found].flatMap(([start, count]) => (count * 2 >= weeks ? start : [])).sort((a, b) => a - b);
  return { zone: followed, starts };
}

/** shortcut: after ten years a change of the clocks skips no bar any more, look farther once somebody plans that far ahead. */
const MOST_WEEKS = 520;

/** Counts from the bar at `last` on, through weeks with these starts. */
function countOn(starts: readonly number[], last: number, zone: string): Ahead {
  const now = toZoned(last, zone);
  const thisWeek = now - (now % WEEK);
  const untilIn = (time: number) => countFirst(starts.length, (i) => starts[i]! <= time);
  const gone = untilIn(now - thisWeek);
  const offsetAt = (local: number) => local - fromZoned(local, zone);
  // Places of the weeks that no moment has, because the clocks go forward over them. `fromZoned` gives them the moment of a later one.
  const skipped: number[] = [];
  let looked = 0; // so many weeks
  const skippedUntil = (week: number): readonly number[] => {
    for (; looked <= Math.min(week, MOST_WEEKS); looked++) {
      const from = thisWeek + looked * WEEK;
      if (offsetAt(from + WEEK) <= offsetAt(from)) {
        continue;
      }
      starts.forEach((start, i) => {
        const place = looked * starts.length + i;
        if (place >= gone && toZoned(fromZoned(from + start, zone), zone) !== from + start) {
          skipped.push(place);
        }
      });
    }
    return skipped;
  };
  return {
    timeOf(later) {
      let place = gone + later - 1;
      const weekOf = () => Math.floor(place / starts.length);
      for (let i = 0; skippedUntil(weekOf())[i]! <= place; i++) {
        place++;
      }
      return fromZoned(thisWeek + weekOf() * WEEK + starts[place % starts.length]!, zone);
    },
    until(time) {
      const passed = toZoned(time, zone) - thisWeek;
      const week = Math.floor(passed / WEEK);
      const place = week * starts.length + untilIn(passed - week * WEEK);
      return place - gone - skippedUntil(week).filter((each) => each < place).length;
    },
  };
}

const learned = new WeakMap<Timed, { readonly length: number; readonly last: number; readonly ahead: Ahead | null }>();

/**
 * The bars after the last one, as the last weeks had them: over nights and weekends, but not over holidays. Null: nobody can tell.
 * `zone` is that of the exchange, UTC for days.
 */
export function aheadOf(bars: readonly Timed[], interval: Interval, zone: string): Ahead | null {
  // The last bar is another one with every price, and this is asked for in every frame.
  const key = bars.at(-2);
  if (!key) {
    return null;
  }
  const last = bars.at(-1)!.time;
  const known = learned.get(key);
  if (known?.length === bars.length && known.last === last) {
    return known.ahead;
  }
  const { starts, zone: followed } = learn(bars, interval, zone);
  const ahead = starts.length ? countOn(starts, last, followed) : null;
  learned.set(key, { length: bars.length, last, ahead });
  return ahead;
}
