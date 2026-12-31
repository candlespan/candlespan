import type { Bar, Datafeed } from '@candlespan/core';
import type { SymbolSearch } from '@candlespan/toolbar/symbol-search';

// Ten made-up years, one bar for each week. The last one began on Monday, 21 December 2026.

const WEEK = 7 * 86_400_000;
const WEEKS = 522;
const LAST = Date.UTC(2026, 11, 21);
const cents = (price: number) => Math.round(price * 100) / 100;

/** From one price to another, always the same percentage a week, with waves around it. */
function weeks(from: number, to: number, height: number): Bar[] {
  const closeOf = (i: number) =>
    cents(from * (to / from) ** (i / WEEKS) * Math.exp(height * (Math.sin(i / 7) + 0.3 * Math.sin(i / 1.7))));
  return Array.from({ length: WEEKS }, (_, i) => {
    const [open, close] = [closeOf(i), closeOf(i + 1)];
    return {
      time: LAST - (WEEKS - 1 - i) * WEEK,
      open,
      high: cents(Math.max(open, close) * 1.03),
      low: cents(Math.min(open, close) * 0.97),
      close,
    };
  });
}

const oil = weeks(50, 70, 0.2);
const worst = oil.length - 40;
oil[worst] = { ...oil[worst]!, low: -40.32, close: -37.63 };
oil[worst + 1] = { ...oil[worst + 1]!, open: -14, low: -16.74 };

const histories: Record<string, Bar[]> = { ACME: weeks(370, 100_000, 0.25), OIL: oil };

export const datafeed: Datafeed = {
  async resolveSymbol(symbol) {
    if (!(symbol in histories)) {
      throw new Error(`There are no made-up prices of ${symbol}`);
    }
    return { id: symbol, name: symbol, tickSize: 0.01, timezone: 'Etc/UTC', intervals: ['1W'] };
  },
  // Everything at once: there is nothing older, and nothing changes.
  getBars: async ({ symbol, before }) => (before === undefined ? histories[symbol.id]! : []),
  subscribeBars: () => () => {},
};

const symbols = [
  { symbol: 'ACME', description: 'From 370 to 100,000 in ten years' },
  { symbol: 'OIL', description: 'Below zero for a week' },
];
export const search: SymbolSearch = async (text) => symbols.filter(({ symbol }) => symbol.includes(text.toUpperCase()));
