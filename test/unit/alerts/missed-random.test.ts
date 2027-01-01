import { expect, test } from 'vitest';
import { wasMissed } from '../../../src/alerts/missed.ts';
import type { Crossing, PriceRule } from '../../../src/alerts/types.ts';
import { periodOf, type LastBar } from '../../../src/time/adjusted.ts';
import type { Bar, Interval } from '../../../src/types.ts';
import { randomSource } from '../../helpers/markets.ts';

const HOUR = 3_600_000;
type Data = Parameters<typeof wasMissed>[2];
const dataOf = (bars: readonly Bar[], interval: Interval, timezone: string): Data => ({
  bars,
  interval,
  complete: false,
  waited: 0,
  symbol: { id: 'A', name: '', tickSize: 1, timezone, intervals: [interval] },
});

/** The rule once more, from the newest bar back, with the period of each one on the clock of the exchange. */
function walk({ price, when }: PriceRule, then: LastBar, { bars, interval, symbol: { timezone } }: Data): boolean {
  const { end } = periodOf(then.time, then.interval, timezone, false);
  for (let i = bars.length - 2; i >= 0 && periodOf(bars[i]!.time, interval, timezone, false).start >= end; i--) {
    const { open, high, low, close } = bars[i]!;
    const before = bars[i - 1]?.close ?? open;
    if (when !== 'down' && high >= price && (before < price || open < price || (low < price && close >= price))) {
      return true;
    }
    if (when !== 'up' && low <= price && (before > price || open > price || (high > price && close <= price))) {
      return true;
    }
  }
  return false;
}

const STEPS = {
  '1m': HOUR / 60,
  '30m': HOUR / 2,
  '1h': HOUR,
  '4h': 4 * HOUR,
  '1D': 24 * HOUR,
  '1W': 168 * HOUR,
} as const;
const INTERVALS = Object.keys(STEPS) as (keyof typeof STEPS)[];

test('in 3,000 cases it is what a walk over all bars says, also when it goes on where it was', () => {
  const random = randomSource(15);
  const pick = <T>(from: readonly T[]) => from[Math.floor(random() * from.length)]!;
  const found = { yes: 0, no: 0 };
  for (let round = 0; round < 3000; round++) {
    const interval = pick(INTERVALS);
    let close = 100;
    const bars: Bar[] = [];
    // January, when no clock of these is changed. The last ones reach into February only.
    for (let i = 0, count = 2 + random() * 40; i < count; i++) {
      if (random() < 0.15) {
        continue;
      }
      // Some open somewhere else than the one before has closed.
      const open = random() < 0.2 ? close + Math.round(random() * 6 - 3) : close;
      close = open + Math.round(random() * 4 - 2);
      const high = Math.max(open, close) + Math.round(random());
      bars.push({
        time: Date.UTC(2026, 0, 5) + i * Math.min(STEPS[interval], 24 * HOUR),
        open,
        high,
        low: Math.min(open, close) - Math.round(random()),
        close,
      });
    }
    if (!bars.length) {
      continue;
    }
    const data = dataOf(bars, interval, pick(['UTC', 'America/New_York', 'Asia/Kolkata']));
    const then = { time: pick(bars).time, interval: pick(INTERVALS), open: 100 };
    const rule = {
      kind: 'price',
      price: 96 + Math.round(random() * 8),
      when: pick<Crossing>(['up', 'down', 'reaches']),
    } as const;
    const right = walk(rule, then, data);
    found[right ? 'yes' : 'no']++;
    expect([round, wasMissed(rule, then, data)]).toEqual([round, right]);
    const known = Math.floor(random() * bars.length);
    expect([
      round,
      wasMissed(rule, then, { ...data, bars: bars.slice(0, known) }) || wasMissed(rule, then, data, known),
    ]).toEqual([round, right]);
  }
  expect(Math.min(found.yes, found.no)).toBeGreaterThan(500);
});

test('a week that begins on Sunday has ended on Saturday: the Sunday after it is a new one', () => {
  const at = (day: number, price: number): Bar => ({
    time: Date.UTC(2026, 11, day),
    open: price,
    high: price,
    low: price,
    close: price,
  });
  const missed = (interval: Interval, days: readonly number[], trading: readonly string[]) => {
    const data = dataOf(
      days.map((day, i) => at(day, i === days.length - 2 ? 101 : 99)),
      interval,
      'Asia/Jerusalem',
    );
    const hours = { week: Object.fromEntries(trading.map((day) => [day, ['10:00-15:00']])) };
    return wasMissed(
      { kind: 'price', price: 100, when: 'up' },
      { time: Date.UTC(2026, 11, 6), interval: '1W', open: 99 },
      { ...data, symbol: { ...data.symbol, hours } },
    );
  };
  // 6 and 13 December 2026 are Sundays. The price is reached on the bar before the last. Without a session on Sunday, a week
  // that is stamped with one is the week from the Monday after it.
  const fromSunday = ['sun', 'mon', 'tue', 'wed', 'thu'];
  expect([
    missed('1D', [6, 7, 13, 14], fromSunday),
    missed('1D', [6, 7, 10, 13], fromSunday),
    missed('1W', [6, 13, 20], fromSunday),
    missed('1W', [6, 9, 13], fromSunday),
    missed('1D', [6, 7, 13, 14], ['mon', 'tue', 'wed', 'thu', 'fri']),
  ]).toEqual([true, false, true, false, false]);
});

test('the hour that the clock of the exchange shows twice belongs to the bar that it was', () => {
  // In New York it is 1:00 at 5:00 and again at 6:00 UTC.
  const at = (hour: number, price: number): Bar => ({
    time: Date.UTC(2026, 10, 1, hour),
    open: price,
    high: price,
    low: price,
    close: price,
  });
  const missed = (hour: number, prices: readonly number[]) =>
    wasMissed(
      { kind: 'price', price: 100, when: 'up' },
      { time: Date.UTC(2026, 10, 1, hour), interval: '1h', open: 99 },
      dataOf(
        prices.map((price, i) => at(4 + i, price)),
        '1h',
        'America/New_York',
      ),
    );
  expect([missed(5, [99, 99, 101, 101]), missed(6, [99, 101, 101, 101])]).toEqual([true, false]);
});

test('it looks for the first bar in a few steps, and asks the clock of the exchange for no other', () => {
  let reads = 0;
  const bars = Array.from({ length: 1000 }, (_, i) => ({
    get time() {
      return (reads++, i * 60_000);
    },
    open: 99,
    high: 99,
    low: 99,
    close: 99,
  }));
  expect(
    wasMissed(
      { kind: 'price', price: 100, when: 'up' },
      { time: 0, interval: '1m', open: 99 },
      dataOf(bars, '1m', 'America/New_York'),
    ),
  ).toBe(false);
  expect(reads).toBeLessThan(20);
});
