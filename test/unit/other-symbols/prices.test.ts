import { afterEach, expect, test, vi } from 'vitest';
import { pricesAt } from '../../../src/other-symbols/prices.ts';
import type { Interval } from '../../../src/types.ts';
import { bar } from '../../helpers/bars.ts';

afterEach(() => {
  vi.useRealTimers();
});

const utc = (text: string) => Date.parse(text.includes('T') ? `2026-${text}Z` : `2026-${text}`);
/** The other market has the closes 1, 2, 3 ... */
const closes = (times: string[]) => times.map((time, i) => bar(utc(time), i + 1));

function prices(bars: string[], other: string[], interval: Interval = '1D', now = '12-31') {
  vi.useFakeTimers({ now: utc(now) });
  const list = bars.map((time) => bar(utc(time)));
  const price = pricesAt(list, closes(other), { interval, timezone: 'America/New_York' });
  return list.map((_, i) => price(i));
}

test('an open bar has the newest price, and a closed one that of a bar that opened no later', () => {
  const [hours, coin] = [
    ['03-11T14:30', '03-11T15:30'],
    ['03-11T14:00', '03-11T15:00', '03-11T16:00'],
  ];
  expect(prices(hours, coin, '1h', '03-11T16:10')).toEqual([1, 3]);
  expect(prices(hours, coin, '1h', '03-11T16:31')).toEqual([1, 2]);
});

// The 13th is a Friday.
test.each<[string, string[], string[], (number | null)[]]>([
  ['a young share', ['03-12', '03-13'], ['03-13'], [null, 1]],
  ['a share that is gone', ['03-13', '03-16', '03-17'], ['03-13'], [1, null, null]],
  [
    'six days without a trade',
    ['03-12', '03-13', '03-16', '03-17', '03-18', '03-19', '03-20'],
    ['03-12', '03-20'],
    [1, 1, 1, 1, 1, 1, 2],
  ],
  ['a holiday of the other market', ['03-13', '03-16', '03-17'], ['03-13', '03-17'], [1, 1, 2]],
  ['a holiday of our market', ['03-13', '03-17'], ['03-13', '03-16', '03-17'], [1, 3]],
])('%s', (_name, bars, other, expected) => {
  expect(prices(bars, other)).toEqual(expected);
});

test('weeks with other stamps', () => {
  expect(prices(['03-02', '03-09'], ['02-22', '03-01', '03-13'], '1W')).toEqual([2, 3]);
});

test('about without a timezone throws', () => {
  for (const about of [undefined, {}, { interval: '1D' }, { timezone: 'UTC' }]) {
    expect(() => pricesAt([], [], about as never)).toThrow('pricesAt needs an interval and a timezone');
  }
});
