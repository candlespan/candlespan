import type { Bar, Datafeed, Interval } from '@candlespan/core';
import type { Rows } from './csv.ts';

const [MINUTE, HOUR, DAY] = [60_000, 3_600_000, 86_400_000];
const SPANS: readonly (readonly [Interval, number])[] = [
  ...([
    ['1M', 28 * DAY],
    ['1W', 7 * DAY],
    ['1D', DAY],
  ] as const),
  ...([
    ['4h', 4 * HOUR],
    ['1h', HOUR],
  ] as const),
  ...([
    ['30m', 30 * MINUTE],
    ['15m', 15 * MINUTE],
    ['5m', 5 * MINUTE],
    ['1m', MINUTE],
    ['1s', 1000],
  ] as const),
];

/** How long one bar is: the longest span that fits between any two rows. One row alone says nothing, so it counts as a minute. */
export function intervalOf(bars: readonly Bar[]): Interval {
  const smallest = bars.reduce(
    (least, { time }, i) => (i ? Math.min(least, time - bars[i - 1]!.time) : least),
    Infinity,
  );
  return smallest === Infinity ? '1m' : (SPANS.find(([, span]) => span <= smallest)?.[0] ?? '1s');
}

/** The rows of a file as a history. In place of the array you can later ask a server here: the chart sees no difference. */
export function historyOf({ bars, decimals }: Rows, interval: Interval): Datafeed {
  return {
    async resolveSymbol() {
      // Two decimals at least, as for most prices. More than eight come from the arithmetic of a spreadsheet.
      const tickSize = Number(`1e-${Math.min(8, Math.max(2, decimals))}`);
      return { id: 'my-file', name: 'My file', tickSize, timezone: 'Etc/UTC', intervals: [interval] };
    },
    // The newest bars that opened before `before`, and not at it. Without `before` the newest ones of all.
    async getBars({ before = Infinity, limit }) {
      return bars.filter(({ time }) => time < before).slice(-limit);
    },
    subscribeBars(_, { onDisconnect }) {
      // No price will ever come, so the chart says "Not live". Without this line the last close would look like the price of now.
      onDisconnect();
      return () => {};
    },
  };
}
