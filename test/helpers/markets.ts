import type { Bar } from '../../src/types.ts';
import { generateBars } from './bars.ts';

const MINUTE = 60_000;

/** Markets in New York, each with a second description that shares nothing with the session parser. */
export interface Market {
  name: string;
  session: string;
  corrections?: string;
  /** Minutes on the clock since the session opened, or null while closed. Weekday 0 is Sunday. */
  minuteOf(weekday: number, minute: number, date: string): number | null;
}

const between = (minute: number, open: number, close: number) =>
  minute >= open && minute < close ? minute - open : null;

export const MARKETS: Market[] = [
  {
    name: 'stock',
    session: '0930-1600',
    corrections: '0930-1300:20261127',
    minuteOf: (weekday, minute, date) =>
      weekday === 0 || weekday === 6 ? null : between(minute, 570, date === '11/27/2026' ? 780 : 960),
  },
  {
    name: 'stock with a lunch break',
    session: '0930-1130,1300-1600',
    minuteOf: (weekday, minute) =>
      weekday === 0 || weekday === 6 ? null : (between(minute, 570, 690) ?? between(minute, 780, 960)),
  },
  {
    name: 'overnight futures',
    session: '1700-1600',
    minuteOf: (weekday, minute) =>
      minute >= 1020
        ? weekday <= 4
          ? minute - 1020
          : null
        : minute < 960 && weekday >= 1 && weekday <= 5
          ? minute + 420
          : null,
  },
  {
    // This one trades while the clocks change.
    name: 'overnight futures on every day',
    session: '1700-1600:1234567',
    minuteOf: (_weekday, minute) => (minute >= 1020 ? minute - 1020 : minute < 960 ? minute + 420 : null),
  },
  { name: '24x7', session: '24x7', minuteOf: (_weekday, minute) => minute },
];

export interface Minute {
  time: number;
  weekday: number;
  minute: number; // of the day, on the clock
  date: string; // M/D/YYYY
}

const DAYS = ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'];
const format = new Intl.DateTimeFormat('en-US', {
  timeZone: 'America/New_York',
  hourCycle: 'h23',
  weekday: 'short',
  year: 'numeric',
  month: 'numeric',
  day: 'numeric',
  hour: '2-digit',
  minute: '2-digit',
});

/** Every minute between two dates, as a clock in New York shows it. */
export function newYorkMinutes(from: string, to: string): Minute[] {
  const minutes: Minute[] = [];
  for (let time = Date.parse(from); time < Date.parse(to); time += MINUTE) {
    const [weekday, date, clock] = format.format(time).split(', ') as [string, string, string];
    minutes.push({
      time,
      weekday: DAYS.indexOf(weekday),
      date,
      minute: Number(clock.slice(0, 2)) * 60 + Number(clock.slice(3)),
    });
  }
  return minutes;
}

export function randomSource(seed: number): () => number {
  let state = seed;
  return () => (state = (state * 48271) % 2147483647) / 2147483647;
}

const traded = (time: number) =>
  (time > Date.UTC(2026, 1, 26) && time < Date.UTC(2026, 2, 21)) || time > Date.UTC(2026, 9, 20);

/**
 * Random one-minute bars while the market is open, with missing minutes and closed for some hours or days.
 * Nothing trades in summer, which keeps the tests fast.
 */
export function marketHistory(market: Market, minutes: readonly Minute[], seed: number): Bar[] {
  const random = randomSource(seed);
  let closedUntil = 0;
  const open = minutes.filter(({ time, weekday, minute, date }, i) => {
    if (random() < 1 / 5000) {
      closedUntil = i + Math.round(random() * 3000);
    }
    return i >= closedUntil && random() > 0.15 && traded(time) && market.minuteOf(weekday, minute, date) !== null;
  });
  return generateBars(open.length, { seed }).map((bar, i) => ({ ...bar, time: open[i]!.time }));
}

/** Groups one-minute bars by walking over every minute, also those without a bar. */
export function naiveBars(market: Market, minutes: readonly Minute[], source: readonly Bar[], step: number): Bar[] {
  const byTime = new Map(source.map((bar) => [bar.time, bar]));
  const groups = new Map<number, Bar[]>();
  let start = NaN;
  let before: number | null = null;
  for (const { time, weekday, minute, date } of minutes) {
    const now = market.minuteOf(weekday, minute, date);
    if (now !== null) {
      // The clock shows a boundary, or has jumped over one.
      const jumped = before !== null && now > before + 1 && Math.floor(now / step) > Math.floor(before / step);
      if (before === null || now % step === 0 || jumped) {
        start = time;
      }
      const bar = byTime.get(time);
      const group = groups.get(start);
      if (bar && group) {
        group.push(bar);
      } else if (bar) {
        groups.set(start, [bar]);
      }
    }
    before = now;
  }
  return [...groups].map(([time, group]) => ({
    time,
    open: group[0]!.open,
    high: Math.max(...group.map((bar) => bar.high)),
    low: Math.min(...group.map((bar) => bar.low)),
    close: group.at(-1)!.close,
    volume: group.reduce((sum, bar) => sum + bar.volume!, 0),
  }));
}

/** The first bar in which two lists differ, or null. Much faster than toEqual on long lists. */
export function firstDifference(actual: readonly Bar[], expected: readonly Bar[]): unknown {
  for (let i = 0; i < Math.max(actual.length, expected.length); i++) {
    const [a, b] = [JSON.stringify(actual[i]), JSON.stringify(expected[i])];
    if (a !== b) {
      return { i, time: new Date((expected[i] ?? actual[i])!.time).toISOString(), actual: a, expected: b };
    }
  }
  return null;
}
