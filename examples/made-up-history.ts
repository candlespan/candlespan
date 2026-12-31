import type { Bar, Datafeed, Interval } from '../src/types.ts';

// Prices to try the chart on without a network. All of them are made up, but for three days of oil.

const DAY = 86_400_000;
const cents = (price: number) => Number(price.toFixed(2));

/** High and low are 2 % beyond the two prices. */
const bar = (time: number, open: number, close: number): Bar => ({
  time,
  open,
  high: cents(Math.max(open, close) * 1.02),
  low: cents(Math.min(open, close) * 0.98),
  close,
});

/** Midnights from a Monday on, without Saturdays and Sundays. */
const weekdays = (monday: number, count: number) =>
  Array.from({ length: count }, (_, i) => monday + (i + 2 * Math.floor(i / 5)) * DAY);

/** From one price to another while `part` goes from 0 to 1, in so many waves of a certain height. */
const between = (from: number, to: number, part: number, waves: number, height: number) =>
  cents(from * (to / from) ** part * Math.exp(height * Math.sin(2 * Math.PI * waves * part)));

/** 522 weeks from Monday, 4 January 2016: 370 at first, 100,000 at last, twelve waves between. */
export function tenYears(): Bar[] {
  const close = (i: number) => between(370, 100_000, i / 521, 12, 0.35);
  return Array.from({ length: 522 }, (_, i) => bar(Date.UTC(2016, 0, 4) + i * 7 * DAY, close(i - 1), close(i)));
}

/** The weekdays from 2 March to 29 May 2020. The close of the 17th and all of the 20th and 21st of April are those of the futures contract for May. */
export function oilOfApril2020(): Bar[] {
  const close = (i: number) =>
    i < 35 ? between(47, 18.27, i / 34, 6, 0.06) : between(10.01, 35, (i - 36) / 28, 6, 0.06);
  return weekdays(Date.UTC(2020, 2, 2), 65).map((time, i) => {
    if (i === 35) {
      return { time, open: 17.73, high: 17.85, low: -40.32, close: -37.63 };
    }
    if (i === 36) {
      return { time, open: -14, high: 13.86, low: -16.74, close: 10.01 };
    }
    return bar(time, close(i - 1), close(i));
  });
}

/** 120 weekdays that end on Friday, 13 March 2026, prices from 44 to 56, the last close is 50. The same list in every call. */
export function acme(): Bar[] {
  const wave = (i: number, height: number, length: number) => height * Math.sin((119 - i) / length);
  const close = (i: number) => cents(50 + wave(i, 3, 18) + wave(i, 1.2, 5) + wave(i, 0.5, 1.7));
  return weekdays(Date.UTC(2025, 8, 29), 120).map((time, i) => {
    const [open, last] = [close(i - 1), close(i)];
    return { ...bar(time, open, last), volume: Math.round(200_000 * (1 + Math.abs(last - open))) };
  });
}

/** Serves each list as a whole under its symbol. There is nothing older and nothing live. */
export function historyFeed(
  lists: Readonly<Record<string, { bars: readonly Bar[]; interval: Interval; tickSize: number }>>,
): Datafeed {
  return {
    async resolveSymbol(symbol) {
      if (!Object.hasOwn(lists, symbol)) {
        throw new Error(`There are no made-up prices of ${symbol}`);
      }
      const { interval, tickSize } = lists[symbol]!;
      return { id: symbol, name: symbol, tickSize, timezone: 'UTC', intervals: [interval] };
    },
    getBars: async ({ symbol, before }) => (before === undefined ? lists[symbol.id]!.bars : []),
    subscribeBars: () => () => {},
  };
}
