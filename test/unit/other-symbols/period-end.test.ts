import { afterEach, beforeEach, expect, test, vi } from 'vitest';
import { PeriodEnd } from '../../../src/other-symbols/period-end.ts';
import type { Interval } from '../../../src/types.ts';
import { bar } from '../../helpers/bars.ts';

const NEW_YORK = 'America/New_York';
const at = (time: string) => Date.parse(`${time}Z`);

beforeEach(() => {
  vi.useFakeTimers();
});
afterEach(() => {
  vi.useRealTimers();
});

/** The last bar began at `time`, and it is `now`. */
function look(time: string, now: string, interval: Interval, closed?: true) {
  vi.setSystemTime(at(now));
  const ended = vi.fn(() => void ends.push(new Date().toJSON().slice(0, 19)));
  const ends: string[] = [];
  const period = new PeriodEnd(ended);
  period.look({ ...bar(at(time)), ...(closed && { closed }) }, interval, NEW_YORK);
  return { period, ends };
}

test('an hour: at its end, once', () => {
  const { ends } = look('2026-03-13T15:30:00', '2026-03-13T16:10:00', '1h');
  vi.advanceTimersByTime(20 * 60_000 - 1);
  expect(ends).toEqual([]);
  vi.advanceTimersByTime(1);
  expect(ends).toEqual(['2026-03-13T16:30:00']);
  expect(vi.getTimerCount()).toBe(0);
});

test('a new price: still one timer', () => {
  const { period, ends } = look('2026-03-13T15:30:00', '2026-03-13T16:10:00', '1h');
  for (const close of [11, 12]) {
    period.look(bar(at('2026-03-13T15:30:00'), close), '1h', NEW_YORK);
  }
  expect(vi.getTimerCount()).toBe(1);
  vi.advanceTimersByTime(3_600_000);
  expect(ends).toHaveLength(1);
});

test('a day ends at midnight in New York', () => {
  const { ends } = look('2026-03-13T00:00:00', '2026-03-13T21:00:00', '1D');
  vi.advanceTimersByTime(3 * 86_400_000);
  expect(ends).toEqual(['2026-03-14T04:00:00']);
});

test('a month is longer than a timer can wait', () => {
  const { ends } = look('2026-03-01T00:00:00', '2026-03-01T12:00:00', '1M');
  vi.advanceTimersByTime(29 * 86_400_000);
  expect([ends, vi.getTimerCount()]).toEqual([[], 1]);
  vi.advanceTimersByTime(5 * 86_400_000);
  expect(ends).toEqual(['2026-04-01T04:00:00']);
});

test.each([
  ['one that says that it is closed', '2026-03-13T16:10:00', true],
  ['one that has ended', '2026-03-13T16:30:00', undefined],
] as const)('no timer: %s', (_, now, closed) => {
  look('2026-03-13T15:30:00', now, '1h', closed);
  expect(vi.getTimerCount()).toBe(0);
});

test('without a bar, and after stop, there is no timer', () => {
  const { period, ends } = look('2026-03-13T15:30:00', '2026-03-13T16:10:00', '1h');
  period.look(undefined, '1h', NEW_YORK);
  expect(vi.getTimerCount()).toBe(0);
  period.look(bar(at('2026-03-13T15:30:00')), '1h', NEW_YORK);
  period.stop();
  expect(vi.getTimerCount()).toBe(0);
  vi.advanceTimersByTime(3_600_000);
  expect([period.check(), ends]).toEqual([false, []]);
});

test('a timer that is late: a frame finds out before it', () => {
  const { period, ends } = look('2026-03-13T15:30:00', '2026-03-13T16:10:00', '1h');
  expect(period.check()).toBe(false);
  vi.setSystemTime(at('2026-03-13T16:31:00'));
  expect([period.check(), period.check(), ends.length, vi.getTimerCount()]).toEqual([true, false, 1, 0]);
});

test('where a day does not end at midnight it asks again, but not without a pause', () => {
  // The clock goes from 24:00 back to 23:00 there, so the day has one hour more.
  vi.setSystemTime(at('2024-11-02T20:00:00'));
  const ended = vi.fn();
  new PeriodEnd(ended).look(bar(at('2024-11-02T00:00:00')), '1D', 'America/Havana');
  vi.advanceTimersByTime(12 * 3_600_000);
  expect(ended).toHaveBeenCalledTimes(1);
  expect(vi.getTimerCount()).toBe(0);
});
