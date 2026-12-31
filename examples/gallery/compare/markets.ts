import type { Bar, Datafeed, Interval, LiveHandlers, LiveRequest } from '@candlespan/core';
import type { SymbolSearch } from '@candlespan/toolbar/symbol-search';

// Made-up markets with hours of their own. Every price comes from the time alone, so an hour, a day and a reload always fit together.

const MINUTE = 60_000;
const DAY = 1440 * MINUTE;
const LENGTHS: Record<Interval, number> = { '5m': 5 * MINUTE, '1h': 60 * MINUTE, '1D': DAY };
const FIRST_DAY = Date.UTC(2024, 0, 1);

interface Market {
  symbol: string;
  description: string;
  /** From when to when it is open, Monday to Friday: 14.5 is 14:30 in UTC. Without them: day and night. */
  hours?: [open: number, close: number];
  currency?: string;
  priceAt(time: number): number;
}

/** How long a wave is, in days, and how much of the way up and down is its own. */
const WAVES = [
  [290, 0.4],
  [97, 0.2],
  [23, 0.16],
  [6.1, 0.1],
  [1.7, 0.07],
  [0.21, 0.04],
  [0.013, 0.02],
  [0.0005, 0.01],
] as const;

/** Up to `swing` above and below `middle`: 0.1 is a tenth of it. Another `seed` gives other waves. */
const waves = (middle: number, swing: number, seed: number) => (time: number) => {
  const height = WAVES.reduce(
    (sum, [days, share], i) => sum + share * Math.sin((2 * Math.PI * time) / (days * DAY) + seed * (i + 1)),
    0,
  );
  return Number((middle * (1 + swing * height)).toFixed(2));
};

const MARKETS: Market[] = [
  { symbol: 'ACME', description: 'Acme Corporation', hours: [14.5, 21], priceAt: waves(50, 0.3, 1) },
  { symbol: 'ZETA', description: 'Zeta Industries', hours: [14.5, 21], priceAt: waves(180, 0.4, 5) },
  { symbol: 'BIG500', description: 'Index of 500 companies', hours: [14.5, 21], priceAt: waves(5400, 0.12, 2) },
  {
    symbol: 'EAST225',
    description: 'Index of 225 companies in Tokyo',
    hours: [0, 6.5],
    currency: 'JPY',
    priceAt: waves(38_000, 0.15, 3),
  },
  { symbol: 'COIN', description: 'A coin, traded day and night', priceAt: waves(80_000, 0.4, 4) },
];

function marketOf(symbol: string): Market {
  const market = MARKETS.find((each) => each.symbol === symbol);
  if (!market) {
    throw new Error(`There are no made-up prices of ${symbol}`);
  }
  return market;
}

const startOfDay = (time: number) => Math.floor(time / DAY) * DAY;

/** The bars that begin on this day, as they are at the moment `now`. None if the market is closed. */
function barsOf({ hours, priceAt }: Market, interval: Interval, day: number, now: number): Bar[] {
  if (hours && [0, 6].includes(new Date(day).getUTCDay())) {
    return [];
  }
  const [open, close] = (hours ?? [0, 24]).map((hour) => day + hour * 60 * MINUTE) as [number, number];
  const bars: Bar[] = [];
  for (let from = open; from < close && from <= now; from += LENGTHS[interval]!) {
    const to = Math.min(from + LENGTHS[interval]!, close, now);
    const prices: number[] = [];
    for (let time = from; time < to; time += MINUTE) {
      prices.push(priceAt(time));
    }
    prices.push(priceAt(to));
    // A day has midnight as its time, whenever the market opens.
    const time = interval === '1D' ? day : from;
    bars.push({ time, open: prices[0]!, high: Math.max(...prices), low: Math.min(...prices), close: prices.at(-1)! });
  }
  return bars;
}

const listeners = new Set<LiveRequest & { handlers: LiveHandlers }>();
let before = Date.now();
setInterval(() => {
  const now = Date.now();
  for (const { symbol, interval, handlers } of listeners) {
    const ended = ({ time }: Bar) => interval !== '1D' && time + LENGTHS[interval]! < before;
    for (const bar of barsOf(marketOf(symbol.id), interval, startOfDay(now), now)) {
      if (!ended(bar)) {
        handlers.onBar(bar);
      }
    }
  }
  before = now;
}, 500);

export const datafeed: Datafeed = {
  async resolveSymbol(symbol) {
    // Prices in another currency are compared as they are. The row of the symbol says which one it is.
    const { currency = 'USD' } = marketOf(symbol);
    return { id: symbol, name: symbol, tickSize: 0.01, timezone: 'Etc/UTC', intervals: ['5m', '1h', '1D'], currency };
  },
  async getBars({ symbol, interval, before = Infinity, limit }) {
    const now = Date.now();
    let bars: Bar[] = [];
    for (let day = startOfDay(Math.min(now, before)); day >= FIRST_DAY && bars.length < limit; day -= DAY) {
      bars = [...barsOf(marketOf(symbol.id), interval, day, now).filter(({ time }) => time < before), ...bars];
    }
    return bars.slice(-limit);
  },
  subscribeBars(request, handlers) {
    const listener = { ...request, handlers };
    listeners.add(listener);
    return () => listeners.delete(listener);
  },
};

/** Ask your server here. The signal aborts when the trader types on. */
export const search: SymbolSearch = async (text) => {
  const typed = text.toUpperCase();
  return MARKETS.filter(
    ({ symbol, description }) => symbol.includes(typed) || description.toUpperCase().includes(typed),
  );
};
