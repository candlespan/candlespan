import { expect, test } from 'vitest';
import { matchBars } from '../../../src/time/match.ts';
import type { Bar, Interval } from '../../../src/types.ts';
import { bar } from '../../helpers/bars.ts';

// New York, March 2026: the 13th is a Friday, the clock changes on the 8th.
const NY = 'America/New_York';
const utc = (text: string) => Date.parse(text.includes('T') ? `${text}Z` : text);
const at = (...times: string[]) => times.map((time) => bar(utc(time)));
const days = (...dates: string[]) => at(...dates.map((date) => `2026-${date}`));
const LATER = '2027-01-01T00:00';

type Seen = [index: number, ...('past' | 'later' | 'ended')[]] | null;

/** What belongs to each bar of the chart, and whether its last one is open. */
function match(
  bars: readonly Bar[],
  other: readonly Bar[],
  interval: Interval,
  now = LATER,
): { open: boolean; seen: Seen[] } {
  const { open, at } = matchBars(bars, other, { interval, timezone: NY }, utc(now));
  const seen = bars.map((_, i): Seen => {
    const source = at(i);
    return (
      source && [
        source.index,
        ...(source.past ? (['past'] as const) : []),
        ...(source.later ? (['later'] as const) : []),
        ...(source.ended ? (['ended'] as const) : []),
      ]
    );
  });
  return { open, seen };
}

const hours = at('2026-03-11T14:30', '2026-03-11T15:30');
const coin = at('2026-03-11T14:00', '2026-03-11T15:00', '2026-03-11T16:00');

test('hours at :30 against hours at :00', () => {
  expect(match(hours, coin, '1h', '2026-03-11T16:10')).toEqual({ open: true, seen: [[0], [2]] });
  expect(match(hours, coin, '1h', '2026-03-11T16:31')).toEqual({ open: false, seen: [[0], [1]] });
});

test('closed: true ends the bar before the clock does', () => {
  const closed = [hours[0]!, { ...hours[1]!, closed: true }];
  expect(match(closed, coin, '1h', '2026-03-11T16:10')).toEqual({ open: false, seen: [[0], [1]] });
});

test('a day off in between is flat and past', () => {
  expect(match(days('03-13', '03-14', '03-15'), days('03-13', '03-15'), '1D').seen).toEqual([[0], [0, 'past'], [1]]);
});

test('the share is gone', () => {
  const seen = [[0], [0, 'past', 'ended'], [0, 'past', 'ended']];
  const bars = days('03-13', '03-14', '03-15');
  expect(match(bars, days('03-13'), '1D')).toEqual({ open: false, seen });
  // Also while the last bar is open.
  expect(match(bars, days('03-13'), '1D', '2026-03-15T15:00')).toEqual({ open: true, seen });
});

test('minutes without a trade', () => {
  const bars = at('2026-03-11T13:30', '2026-03-11T13:35', '2026-03-11T13:40');
  expect(match(bars, at('2026-03-11T13:25', '2026-03-11T13:40'), '5m').seen).toEqual([[0, 'past'], [0, 'past'], [1]]);
});

test('an offset of half an hour is no gap', () => {
  expect(match(hours.slice(0, 1), coin.slice(0, 1), '1h').seen).toEqual([[0]]);
});

test('before its first bar', () => {
  expect(match(days('03-12', '03-13'), days('03-13'), '1D').seen).toEqual([null, [0]]);
});

test('weeks stamped Sunday, Monday and Friday belong together', () => {
  // Saturday is the week after, as Sunday.
  for (const stamp of ['2026-02-28', '2026-03-01', '2026-03-02', '2026-03-06']) {
    expect(match(at(stamp), at('2026-02-23', '2026-03-02', '2026-03-09'), '1W').seen).toEqual([[1]]);
    expect(match(at('2026-03-02'), at('2026-02-23', stamp, '2026-03-09'), '1W').seen).toEqual([[1]]);
  }
});

test('months of any day', () => {
  expect(match(at('2026-03-31'), at('2026-02-02', '2026-03-02', '2026-04-01'), '1M').seen).toEqual([[1]]);
});

test('a share that ended in February has no price for March, though that month begins 28 days later', () => {
  expect(match(days('02-01', '03-01'), days('01-02', '02-02'), '1M').seen).toEqual([[1], [1, 'past', 'ended']]);
  // Without trades in between.
  expect(match(days('02-01', '03-01', '04-01'), days('02-02', '04-01'), '1M').seen).toEqual([[0], [0, 'past'], [1]]);
});

test('two days end when the next bar begins', () => {
  const bars = days('03-13', '03-17');
  expect(match(bars, days('03-13', '03-19'), '2D').seen).toEqual([[0], [0]]);
  expect(match(bars, days('03-13'), '2D').seen).toEqual([[0], [0, 'past', 'ended']]);
  // Of one day the end is known.
  expect(match(bars, days('03-13', '03-19'), '1D').seen).toEqual([[0], [0, 'past']]);
});

test('Friday closed, a coin on Saturday and Sunday', () => {
  expect(match(days('03-13'), days('03-13', '03-14', '03-15'), '1D', '2026-03-15T16:00')).toEqual({
    open: false,
    seen: [[0]],
  });
});

test('Friday is open until midnight in New York', () => {
  const weekend = days('03-13', '03-14');
  expect(match(days('03-13'), weekend, '1D', '2026-03-14T03:59')).toEqual({ open: true, seen: [[1, 'later']] });
  expect(match(days('03-13'), weekend, '1D', '2026-03-14T04:00')).toEqual({ open: false, seen: [[0]] });
});

test('while the last bar is open the newest one can be of the next week or month already, or of the same', () => {
  const sunday = '2026-03-16T02:00';
  expect(match(days('03-09'), days('03-09', '03-16'), '1W', sunday)).toEqual({ open: true, seen: [[1, 'later']] });
  expect(match(days('03-09'), days('03-09', '03-13'), '1W', sunday)).toEqual({ open: true, seen: [[1]] });
  const evening = '2026-04-01T02:00';
  expect(match(days('03-02'), days('03-02', '04-01'), '1M', evening)).toEqual({ open: true, seen: [[1, 'later']] });
  expect(match(days('03-02'), days('03-02', '03-31'), '1M', evening)).toEqual({ open: true, seen: [[1]] });
});

test('the night of the change of the clock', () => {
  const night = at('2026-03-08T05:00', '2026-03-08T06:00', '2026-03-08T07:00', '2026-03-08T08:00');
  expect(match(night, night, '1h').seen).toEqual([[0], [1], [2], [3]]);
});

test('no other bars, no bars, an index that is not there', () => {
  expect(match(days('03-13'), [], '1D').seen).toEqual([null]);
  const about = { interval: '1D', timezone: NY } as const;
  expect(matchBars([], days('03-13'), about)).toMatchObject({ open: false });
  for (const index of [-1, 1, 0.5]) {
    expect(matchBars(days('03-13'), days('03-13'), about).at(index)).toBe(null);
  }
});

test('in whatever order the bars are asked for, the answers are the same', () => {
  const time = (minute: number) => Date.UTC(2026, 2, 12) + minute * 60_000;
  const bars = Array.from({ length: 200 }, (_, i) => bar(time(i), 1));
  // Gaps of one to seven minutes.
  const other = Array.from({ length: 60 }, (_, i) => bar(time(i * 3 + ((i * i) % 5)), i));
  const about = { interval: '1m', timezone: 'Etc/UTC' } as const;
  const now = time(1000);
  const fresh = bars.map((_, i) => matchBars(bars, other, about, now).at(i));
  const one = matchBars(bars, other, about, now);
  const orders = [bars.map((_, i) => i), bars.map((_, i) => 199 - i), bars.map((_, i) => (i * 73) % 200)];
  for (const order of orders) {
    expect(order.map((i) => one.at(i))).toEqual(order.map((i) => fresh[i]));
  }
});
