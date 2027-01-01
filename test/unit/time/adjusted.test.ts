import { expect, test } from 'vitest';
import { pricesSince, type LastBar } from '../../../src/time/adjusted.ts';
import type { Bar, Interval, TradingHours } from '../../../src/types.ts';
import { generateBars } from '../../helpers/bars.ts';

const [HOUR, DAY] = [3_600_000, 86_400_000];
const at = (day: string) => Date.parse(day);
const days = (first: string, count: number, step = DAY): Bar[] =>
  Array.from({ length: count }, (_, i) => ({ time: at(first) + i * step, open: 100, high: 104, low: 98, close: 101 }));
const times = (bars: readonly Bar[], factor: number) =>
  bars.map((bar) => ({
    ...bar,
    open: bar.open * factor,
    high: bar.high * factor,
    low: bar.low * factor,
    close: bar.close * factor,
  }));

const March = days('2026-03-02', 20);
const then: LastBar = { time: at('2026-03-12'), interval: '1D', open: 100 };
const since = (
  lastBar: Partial<LastBar>,
  bars: readonly Bar[] = March,
  interval: Interval = '1D',
  complete = false,
  timezone = 'America/New_York',
  hours?: TradingHours,
) => pricesSince({ ...then, ...lastBar }, bars, { interval, complete, symbol: { timezone, hours } });

test('up to 3 % outside of the bar of then', () => {
  expect([100, 107.1, 107.2, 95.1, 95].map((open) => since({ open }))).toEqual([
    'same',
    'same',
    'changed',
    'same',
    'changed',
  ]);
});

test('splits are found, and a small dividend is not', () => {
  const near = March.map((bar) => ({ ...bar, high: 101, low: 99 }));
  expect([1 / 2, 1 / 1.5, 1 / 1.1, 2, 0.98].map((factor) => since({}, times(near, factor)))).toEqual([
    'changed',
    'changed',
    'changed',
    'changed',
    'same',
  ]);
});

test('set on days, looked at on hours, weeks and months', () => {
  const views: [Interval, Bar[]][] = [
    ['1h', days('2026-03-10', 200, HOUR)],
    ['1W', days('2026-02-02', 12, 7 * DAY)],
    ['1M', [...days('2026-02-01', 1), ...days('2026-03-01', 1), ...days('2026-04-01', 1)]],
  ];
  for (const [interval, bars] of views) {
    expect([since({}, bars, interval), since({}, times(bars, 0.5), interval)]).toEqual(['same', 'changed']);
  }
});

test('set on an hour, looked at on days: the day at the exchange', () => {
  const bars = March.map((bar) => (bar.time === at('2026-03-13') ? { ...bar, low: 101, high: 106 } : bar));
  // Still the 12th in New York.
  expect(since({ time: at('2026-03-13T02:00Z'), interval: '1h', open: 95.5 }, bars)).toBe('same');
  expect(since({ time: at('2026-03-13'), open: 95.5 }, bars)).toBe('changed');
});

test('the bar of then is not loaded', () => {
  expect([since({}, days('2026-03-13', 5)), since({}, days('2026-03-02', 5)), since({}, [])]).toEqual([
    'unknown',
    'unknown',
    'unknown',
  ]);
});

test('half of the day of then is loaded', () => {
  const [half, whole] = [days('2026-03-12T16:00Z', 30, HOUR), days('2026-03-12T01:00Z', 15, HOUR)];
  expect([since({}, half, '1h'), since({}, half, '1h', true), since({}, whole, '1h')]).toEqual([
    'unknown',
    'same',
    'same',
  ]);
});

test('an hour that the clock of the exchange shows twice in autumn is two bars', () => {
  const first = at('2026-11-01T05:00Z');
  const bars = [100, 50, 50].map((price, i) => ({
    time: first + i * HOUR,
    open: price,
    high: price,
    low: price,
    close: price,
  }));
  const opens = (open: number, hour: number) => since({ time: first + hour * HOUR, interval: '1h', open }, bars, '1h');
  expect([opens(100, 0), opens(50, 0), opens(100, 1), opens(50, 1)]).toEqual(['same', 'changed', 'changed', 'same']);
  const quarters = Array.from({ length: 16 }, (_, i) => {
    const price = 100 + 10 * i;
    return { time: first + (i * HOUR) / 4, open: price, high: price, low: price, close: price };
  });
  for (const { time, open } of quarters) {
    expect(since({ time, interval: '15m', open }, quarters, '15m')).toBe('same');
  }
});

test('a week is the same one, whatever day it is stamped with', () => {
  const bars = days('2026-02-02', 12, 7 * DAY);
  for (const day of ['2026-03-08', '2026-03-10']) {
    expect(since({ time: at(day), interval: '1W' }, bars, '1W')).toBe('same');
  }
});

test('a week that begins on Sunday: its days are the ones from that Sunday on', () => {
  // 6 December 2026 is a Sunday. That one alone has the prices of then.
  const bars = days('2026-11-29', 15).map((bar, i) => (i === 7 ? bar : { ...bar, open: 50, high: 50, low: 50 }));
  const week = { time: at('2026-12-06'), interval: '1W' } as const;
  const on = (...trading: string[]) =>
    since(week, bars, '1D', false, 'Asia/Jerusalem', {
      week: Object.fromEntries(trading.map((day) => [day, ['10:00-15:00']])),
    });
  expect([on('sun', 'mon', 'tue', 'wed', 'thu'), on('mon', 'tue', 'wed', 'thu', 'fri')]).toEqual(['same', 'changed']);
});

test('prices below 0', () => {
  const bars = March.map((bar) => ({ ...bar, low: -40, high: -36 }));
  expect([-37, -41.3, -34.5].map((open) => since({ open }, bars))).toEqual(['same', 'changed', 'changed']);
});

test('every hour of made-up bars is the same in its day', () => {
  const hours = generateBars(24 * 60, { step: HOUR, start: at('2026-01-05') });
  const own = Array.from({ length: 60 }, (_, i) => hours.slice(i * 24, i * 24 + 24)).map((day) => ({
    time: day[0]!.time,
    open: day[0]!.open,
    close: day.at(-1)!.close,
    high: Math.max(...day.map(({ high }) => high)),
    low: Math.min(...day.map(({ low }) => low)),
  }));
  const wrong = hours.filter(
    ({ time, open }) => since({ time, interval: '1h', open }, own, '1D', false, 'UTC') !== 'same',
  );
  expect(wrong).toEqual([]);
});
