import { expect, test } from 'vitest';
import { wasMissed } from '../../../src/alerts/missed.ts';
import type { Crossing } from '../../../src/alerts/types.ts';
import type { Interval } from '../../../src/types.ts';

const MINUTE = 60_000;
/** Each bar as [open, high, low, close], one minute after the other. The alert was set on the second one. */
function missed(
  when: Crossing,
  bars: readonly (readonly [number, number, number, number])[],
  interval: Interval = '1m',
) {
  const data = {
    symbol: { id: 'A', name: '', tickSize: 1, timezone: 'UTC', intervals: ['1m'] },
    interval: '1m',
    complete: false,
    waited: 0,
  } as const;
  return wasMissed(
    { kind: 'price', price: 100, when },
    { time: MINUTE, interval, open: 99 },
    { ...data, bars: bars.map(([open, high, low, close], i) => ({ time: i * MINUTE, open, high, low, close })) },
  );
}
const flat = (price: number) => [price, price, price, price] as const;
const BELOW = flat(99);

test('a bar that went over the price, up to it, or jumped over it', () => {
  for (const [bar, up, down] of [
    [[99, 101, 99, 99], true, true],
    [[99, 100, 98, 99], true, false],
    [flat(101), true, false],
    [[99, 99.9, 98, 99], false, false],
  ] as const) {
    expect([
      missed('up', [BELOW, BELOW, bar, bar]),
      missed('down', [BELOW, BELOW, bar, bar]),
      missed('reaches', [BELOW, BELOW, bar, bar]),
    ]).toEqual([up, down, up]);
  }
  expect(missed('down', [BELOW, flat(101), flat(99), BELOW])).toBe(true);
});

test('neither the bar in which it was set nor the last one says anything', () => {
  const over = [99, 101, 99, 99] as const;
  expect(missed('reaches', [over, over, BELOW, over])).toBe(false);
  // It was set on a bar of an hour, and all of these are inside of it.
  expect(missed('reaches', [BELOW, BELOW, over, over, over], '1h')).toBe(false);
});

test('a price that the bars only stood on, or touched from the other side, was not reached', () => {
  for (const [before, bar, up, down] of [
    [100, [100, 102, 100, 101], false, false],
    [100, [100, 100, 98, 99], false, false],
    [102, [102, 103, 101, 102], false, false],
    [101, [101, 101, 100, 101], false, true],
    [101, [101, 101, 99, 99], false, true],
    [101, [101, 101, 99, 100], true, true],
    [99, [99, 101, 99, 100], true, true],
    [101, [101, 102, 99, 101], true, true],
  ] as const) {
    const bars = [flat(before), flat(before), bar, flat(bar[3])];
    expect([before, bar, missed('up', bars), missed('down', bars)]).toEqual([before, bar, up, down]);
  }
});

test('a bar that opens on the other side of the price than the one before has closed, and comes back to it', () => {
  for (const [before, bar, up, down] of [
    [101, [99, 102, 99, 99], true, true],
    [101, [99, 100, 98, 99], true, true],
    [101, [99, 99.9, 98, 99], false, true],
    [100, [99, 102, 99, 99], true, true],
    [99, [101, 101, 98, 101], true, true],
    [99, [101, 102, 100, 101], true, true],
    [99, [101, 102, 100.1, 101], true, false],
    [100, [101, 101, 98, 101], true, true],
    // Nobody knows whether it was above or below first.
    [100, [100, 101, 99, 99.5], false, true],
    [100, [100, 101, 99, 100.5], true, false],
  ] as const) {
    const bars = [flat(before), flat(before), bar, flat(bar[3])];
    expect([before, bar, missed('up', bars), missed('down', bars)]).toEqual([before, bar, up, down]);
  }
});

test('the first loaded bar counts by what it says itself, if the alert is older than it', () => {
  const symbol = { id: 'A', name: '', tickSize: 1, timezone: 'UTC', intervals: ['1m'] } as const;
  const missedIn = (
    when: Crossing,
    then: number,
    [open, high, low, close]: readonly [number, number, number, number],
  ) => {
    const first = { time: MINUTE, open, high, low, close };
    const bars = [first, { ...first, time: 2 * MINUTE }];
    const data = { symbol, interval: '1m', complete: false, waited: 0, bars } as const;
    return wasMissed({ kind: 'price', price: 100, when }, { time: then, interval: '1m', open: 99 }, data);
  };
  const [up, down] = [
    [99, 101, 99, 99],
    [101, 101, 99, 101],
  ] as const;
  expect([missedIn('up', 0, up), missedIn('down', 0, down)]).toEqual([true, true]);
  // What was there before it is not known.
  expect([missedIn('up', 0, flat(101)), missedIn('down', 0, flat(99))]).toEqual([false, false]);
  // It is the bar of then.
  expect(missedIn('up', MINUTE, up)).toBe(false);
});

test('a float error in the bars neither hides that a price was reached nor makes it up', () => {
  const [counted, price] = [57 * 0.01, 0.57];
  const inBars = (when: Crossing, closes: readonly number[], lows = closes, highs = closes) =>
    wasMissed(
      { kind: 'price', price, when },
      { time: 0, interval: '1m', open: 0.6 },
      {
        symbol: { id: 'A', name: '', tickSize: 0.01, timezone: 'UTC', intervals: ['1m'] },
        interval: '1m',
        complete: false,
        waited: 0,
        bars: closes.map((close, i) => ({
          time: i * MINUTE,
          open: close,
          high: highs[i]!,
          low: lows[i]!,
          close,
        })),
      },
    );
  expect(counted).toBeGreaterThan(price);
  // Down to it, by the low and by the close.
  expect(inBars('down', [0.6, 0.6, 0.58, 0.58], [0.6, 0.6, counted, 0.58])).toBe(true);
  expect(inBars('down', [0.56, 0.56, counted, 0.56], [0.56, 0.56, 0.56, 0.56], [0.56, 0.56, 0.58, 0.56])).toBe(true);
  // It stood there, and left.
  expect(inBars('down', [counted, counted, 0.56, 0.56])).toBe(false);
  // Its high is no higher than the price.
  expect(inBars('down', [price, price, 0.56, 0.56], [price, price, 0.56, 0.56], [price, price, counted, 0.56])).toBe(
    false,
  );
});
