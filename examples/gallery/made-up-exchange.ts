import type { Bar, Datafeed, Interval } from '@candlespan/core';
import type { SymbolSearch } from '@candlespan/toolbar/symbol-search';
import { createMarket } from './made-up-market.ts';

// Your server has several intervals already. This page puts bars of 5 seconds together, so that the charts can differ.
const PARTS: Partial<Record<Interval, number>> = { '5s': 1, '15s': 3, '30s': 6, '1m': 12 };
const PART = 5000;

const never = new AbortController().signal;

/** Follows one made-up company, and keeps all of its bars of 5 seconds. */
async function follow(seed: number, start: number) {
  const { datafeed } = createMarket({ seed, start });
  const symbol = await datafeed.resolveSymbol('ACME', never);
  const request = { symbol, interval: '5s' } as const;
  const bars = [...(await datafeed.getBars({ ...request, limit: 1000 }, never))];
  const listeners = new Set<() => void>();
  datafeed.subscribeBars(request, {
    onBar(bar) {
      if (bars.at(-1)!.time === bar.time) {
        bars.pop();
      }
      bars.push(bar);
      for (const listener of listeners) {
        listener();
      }
    },
    onDisconnect() {},
    onReconnect() {},
  });
  return { bars, listeners };
}

const markets = { ACME: await follow(7, 100), ZETA: await follow(11, 40) };
const marketOf = (symbol: string) => markets[symbol as keyof typeof markets];

/** Bars of 5 seconds as bars of a longer interval. */
function together(bars: readonly Bar[], interval: Interval): Bar[] {
  const step = PARTS[interval]! * PART;
  const longer: Bar[] = [];
  for (const bar of bars) {
    const time = Math.floor(bar.time / step) * step;
    const last = longer.at(-1);
    const isLastPart = bar.time + PART === time + step;
    if (last?.time !== time) {
      longer.push({ ...bar, time, closed: isLastPart && bar.closed });
    } else {
      longer[longer.length - 1] = {
        ...last,
        high: Math.max(last.high, bar.high),
        low: Math.min(last.low, bar.low),
        close: bar.close,
        volume: last.volume! + bar.volume!,
        closed: isLastPart && bar.closed,
      };
    }
  }
  return longer;
}

export const datafeed: Datafeed = {
  async resolveSymbol(symbol) {
    if (!marketOf(symbol)) {
      throw new Error(`There are no made-up prices of ${symbol}`);
    }
    return {
      id: symbol,
      name: symbol,
      tickSize: 0.01,
      timezone: 'Etc/UTC',
      intervals: Object.keys(PARTS) as Interval[],
    };
  },
  getBars: async ({ symbol, interval, before }) =>
    before === undefined ? together(marketOf(symbol.id).bars, interval) : [],
  subscribeBars({ symbol, interval }, { onBar }) {
    const { bars, listeners } = marketOf(symbol.id);
    // The newest 12 are enough for the last bar of each interval.
    const tell = () => onBar(together(bars.slice(-12), interval).at(-1)!);
    listeners.add(tell);
    return () => void listeners.delete(tell);
  },
};

/** Ask your server here. The signal aborts when the trader types on. */
export const search: SymbolSearch = async (text) =>
  [
    { symbol: 'ACME', description: 'Acme Corporation' },
    { symbol: 'ZETA', description: 'Zeta Industries' },
  ].filter(({ symbol, description }) => `${symbol} ${description}`.toUpperCase().includes(text.toUpperCase()));

/** The price that the change of the day is counted from. Your server knows the close that counts for each symbol. */
export const since = async ({ id }: { id: string }) => {
  const [first] = marketOf(id).bars;
  return { price: first!.open, day: new Date(first!.time - 86_400_000).toISOString().slice(0, 10) };
};
