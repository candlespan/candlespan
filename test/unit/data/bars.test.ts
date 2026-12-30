import { afterEach, expect, test, vi } from 'vitest';
import {
  applyLiveBar,
  checkBar,
  checkBars,
  checkUnit,
  copyBar,
  jumpCheck,
  mergeBars,
  placeBar,
  repeatCheck,
  sameBar,
  sameBarAndVolume,
} from '../../../src/data/bars.ts';
import { intervalMs } from '../../../src/interval.ts';
import type { Bar, Interval } from '../../../src/types.ts';
import { bar, generateBars } from '../../helpers/bars.ts';

afterEach(() => {
  vi.useRealTimers();
});

test('checkBars accepts ascending and empty pages', () => {
  expect(checkBars([bar(1), bar(2)])).toBeNull();
  expect(checkBars([])).toBeNull();
});

test('checkBars requires strictly ascending times', () => {
  expect(checkBars([bar(2), bar(2)])).toMatch(/ascending/);
  expect(checkBars([bar(2), bar(1)])).toMatch(/ascending/);
});

test('checkBars requires finite numbers', () => {
  for (const field of ['time', 'open', 'high', 'low', 'close'] as const) {
    for (const value of [NaN, Infinity, undefined as never]) {
      expect(checkBars([{ ...bar(1), [field]: value }])).toMatch(new RegExp(field));
    }
  }
  expect(checkBars([{ ...bar(1), close: '173.68' as never }])).toMatch(/close.*number/);
});

test('a bar whose highest price is below its lowest one is none', () => {
  expect(checkBars([bar(1), { ...bar(2), high: 9, low: 11 }])).toBe('bar 1: high 9 is below low 11');
  expect(checkBar({ ...bar(1), high: -11, low: -9 })).toBe('high -11 is below low -9');
  // A price can be 0 or below, and a rounded close can be a little outside.
  expect(checkBar({ ...bar(1), open: 0, high: 0, low: -5, close: 0.01 })).toBeNull();
});

test('times in seconds are found by their distance', () => {
  const page = (interval: Interval, unit: number, from = Date.UTC(2026, 0, 1)) =>
    Array.from({ length: 3 }, (_, i) => bar((from + i * intervalMs(interval)) / unit));
  for (const interval of ['1s', '1m', '4h', '1D', '1M'] as const) {
    expect(checkUnit(page(interval, 1000), interval), interval).toMatch(/Unix milliseconds/);
    expect(checkUnit(page(interval, 1), interval), interval).toBeNull();
  }
  // Minutes in place of days are another mistake, and small numbers are right for January 1970. One bar tells nothing.
  expect(checkUnit(page('1m', 1), '1D')).toBeNull();
  expect(checkUnit(page('1D', 1, Date.UTC(1970, 0, 13)), '1D')).toBeNull();
  expect(checkUnit(page('1m', 1000).slice(2), '1m')).toBeNull();
  expect(checkUnit([], '1m')).toBeNull();
});

test('a missing bar or page is a reason, not a crash', () => {
  expect(checkBar(null as never)).toMatch(/object/);
  expect(checkBars([bar(1), undefined as never])).toMatch(/object/);
  expect(checkBars({} as never)).toMatch(/array/);
});

test('mergeBars sorts by time and lets the page win', () => {
  expect(mergeBars([bar(1), bar(2, 5)], [bar(2, 7), bar(3)])).toEqual([bar(1), bar(2, 7), bar(3)]);
  expect(mergeBars([bar(3)], [bar(1), bar(2)]).map((b) => b.time)).toEqual([1, 2, 3]);
  expect(mergeBars([bar(1), bar(4)], [bar(2), bar(3)]).map((b) => b.time)).toEqual([1, 2, 3, 4]);
});

test('applyLiveBar replaces, appends or drops', () => {
  const bars = [bar(1), bar(2)];
  expect(applyLiveBar(bars, bar(2, 7))).toBe('replaced');
  expect(bars).toEqual([bar(1), bar(2, 7)]);
  expect(applyLiveBar(bars, bar(3))).toBe('appended');
  expect(applyLiveBar(bars, bar(1, 99))).toBe('dropped');
  expect(bars).toEqual([bar(1), bar(2, 7), bar(3)]);
  const empty = [] as ReturnType<typeof bar>[];
  expect(applyLiveBar(empty, bar(1))).toBe('appended');
  expect(empty).toEqual([bar(1)]);
});

test('generateBars is repeatable and valid', () => {
  const bars = generateBars(500, { start: 1000, step: 10, seed: 7 });
  expect(bars).toEqual(generateBars(500, { start: 1000, step: 10, seed: 7 }));
  expect(bars).not.toEqual(generateBars(500, { start: 1000, step: 10, seed: 8 }));
  expect(bars.map((b) => b.time)).toEqual(Array.from({ length: 500 }, (_, i) => 1000 + i * 10));
  expect(checkBars(bars)).toBeNull();
  for (const b of bars) {
    expect(b.high).toBeGreaterThanOrEqual(Math.max(b.open, b.close));
    expect(b.low).toBeLessThanOrEqual(Math.min(b.open, b.close));
  }
});

test('rejects a time outside the Date range', () => {
  // 2026-01-01 in nanoseconds instead of milliseconds.
  expect(checkBar(bar(1_767_225_600_000_000_000))).toMatch(/time .*unit/);
  expect(checkBar(bar(-8.65e15))).toMatch(/time .*unit/);
  expect(checkBar(bar(8.64e15))).toBeNull();
});

test.each(['time', 'open', 'high', 'low', 'close'] as const)('a bar with another %s is not the same bar', (field) => {
  expect(sameBar(bar(1), { ...bar(1), [field]: 7 })).toBe(false);
  expect(sameBar(bar(1), bar(1))).toBe(true);
});

test('repeatCheck knows the last 100 bars that it got', () => {
  const repeats = repeatCheck();
  const got = [1, 2, 1, ...Array.from({ length: 99 }, (_, i) => i + 3)].map((time) => repeats(bar(time)));
  expect(got.indexOf(true)).toBe(2);
  expect(got.filter(Boolean)).toHaveLength(1);
  expect(repeats(bar(1))).toBe(true);
  expect(repeats(bar(2))).toBe(false);
});

test('repeatCheck looks at the volume only when told to', () => {
  const [repeats, unchanged] = [repeatCheck(), repeatCheck(sameBarAndVolume)];
  const bars = [5, 5, 6].map((volume) => ({ ...bar(1), volume }));
  expect(bars.map(repeats)).toEqual([false, true, true]);
  expect(bars.map(unchanged)).toEqual([false, true, false]);
});

test('placeBar puts a bar at its place, or over the one with its time', () => {
  const bars = [bar(2), bar(4)];
  expect([bar(3), bar(1), bar(5), bar(4, 7), bar(1, 8)].map((each) => placeBar(bars, each))).toEqual([1, 1, 1, 0, 0]);
  expect(bars).toEqual([bar(1, 8), bar(2), bar(3), bar(4, 7), bar(5)]);
  const empty = [] as ReturnType<typeof bar>[];
  expect(placeBar(empty, bar(1))).toBe(1);
  expect(empty).toEqual([bar(1)]);
});

test('jumpCheck: more than 30 s of silence since the last newer bar, or more than 5 minutes before the very next one', () => {
  vi.useFakeTimers();
  const jumped = jumpCheck(10);
  const after = (seconds: number, time: number, last: number | null) => {
    vi.setSystemTime(Date.now() + seconds * 1000);
    return jumped(bar(time), last === null ? undefined : bar(last));
  };
  expect(after(31, 30, null)).toBe(false); // nothing to compare it with
  expect(after(0, 50, 30)).toBe(false);
  expect(after(31, 70, 50)).toBe(true);
  expect(after(1, 90, 70)).toBe(false); // a quiet market
  expect(after(30, 90, 70)).toBe(false);
  expect(after(31, 100, 90)).toBe(false); // the next interval
  expect(after(31, 100, 100)).toBe(false);
  expect(after(1, 90, 100)).toBe(false);
  expect(after(1, 120, 100)).toBe(true); // the silence was before those two
  expect(after(1, 140, 120)).toBe(false);
  expect(after(300, 150, 140)).toBe(false);
  expect(after(301, 160, 150)).toBe(true);
});

test.each<unknown>(['100', null, NaN, Infinity, {}])('a volume of %j counts as none, and the bar stays', (volume) => {
  const copy = copyBar({ ...bar(1), volume } as Bar);
  expect(copy).toStrictEqual(bar(1));
  expect(copyBar({ ...bar(1), volume: 0 })).toStrictEqual({ ...bar(1), volume: 0 });
});
