import { parseInterval, intervalMs } from '../src/interval.ts';
import { fromZoned, toZoned } from '../src/scale/time-zone.ts';
import type { SymbolSearch } from '../src/symbol-search.ts';
import { startOf } from '../src/time/periods.ts';
import type { Bar, Datafeed, Interval, LiveHandlers, LiveRequest } from '../src/types.ts';
import { wait } from './made-up-study.ts';

// Markets with their own hours, without a network. Every price is made up, and comes from the time alone, so a day closes at
// the price of its last hour, and the same call always gives the same bars.

const MINUTE = 60_000;
const DAY = 86_400_000;
/** How far the clock of the markets goes on from one price to the next. */
const STEP = 5000;
const INTERVALS = ['1m', '5m', '1h', '1D', '1W'] as const;
/** Friday, 13 March 2026, 15:30 in New York. */
const NOW = Date.UTC(2026, 2, 13, 19, 30);

/** How long a wave is, in days, and its share in the height of all of them. */
const WAVES = [
  [97, 0.4],
  [23, 0.25],
  [6.1, 0.15],
  [1.7, 0.1],
  [0.21, 0.07],
  [0.013, 0.03],
] as const;

export interface Market {
  readonly symbol: string;
  readonly name: string;
  readonly exchange: string;
  readonly timezone: string;
  /** 'HH:MM' on the clock of the exchange, Monday to Friday. Null: day and night. */
  readonly session: readonly [open: string, close: string] | null;
  readonly tickSize: number;
  /** Its first day, 'YYYY-MM-DD'. */
  readonly since: string;
  priceAt(time: number): number;
}

/** At most `swing` above and below `middle`: 0.1 is a tenth of it. Another `seed` gives other waves. */
const waving = (middle: number, swing: number, seed: number) => (time: number) =>
  Number(
    (
      middle *
      (1 +
        swing *
          WAVES.reduce(
            (sum, [days, share], i) => sum + share * Math.sin((2 * Math.PI * time) / (days * DAY) + seed * (i + 1)),
            0,
          ))
    ).toFixed(2),
  );

const NEW_YORK = {
  exchange: 'New York',
  timezone: 'America/New_York',
  session: ['09:30', '16:00'],
  tickSize: 0.01,
  since: '2025-01-02',
} as const;

/** ACME stays between 45 and 56. */
export const MARKETS: readonly Market[] = [
  { ...NEW_YORK, symbol: 'ACME', name: 'Acme Corporation', priceAt: waving(50.5, 0.1, 1) },
  { ...NEW_YORK, symbol: 'SPX', name: 'Index of 500 companies', priceAt: waving(5400, 0.06, 2) },
  { ...NEW_YORK, symbol: 'NDX', name: 'Index of 100 companies', priceAt: waving(19_000, 0.08, 2.2) },
  {
    symbol: 'NIKKEI',
    name: 'Index of 225 companies',
    exchange: 'Tokyo',
    timezone: 'Asia/Tokyo',
    session: ['09:00', '15:30'],
    tickSize: 0.01,
    since: '2025-01-06',
    priceAt: waving(38_000, 0.07, 3),
  },
  {
    symbol: 'BTC',
    name: 'Bitcoin',
    exchange: 'Crypto',
    timezone: 'Etc/UTC',
    session: null,
    tickSize: 0.01,
    since: '2025-01-01',
    priceAt: waving(80_000, 0.18, 4),
  },
  { ...NEW_YORK, symbol: 'NEW', name: 'New on the market', since: '2026-03-02', priceAt: waving(30, 0.15, 5) },
];

type Span = readonly [from: number, to: number];

/** `day` is midnight in UTC, which stands for midnight at the exchange. Null: it is closed then. */
function sessionOf({ session, timezone, since }: Market, day: number): Span | null {
  if (day < Date.parse(since)) {
    return null;
  }
  if (!session) {
    return [fromZoned(day, timezone), fromZoned(day + DAY, timezone)];
  }
  if ([0, 6].includes(new Date(day).getUTCDay())) {
    return null;
  }
  const [open, close] = session.map((clock) => fromZoned(day + Date.parse(`1970-01-01T${clock}Z`), timezone)) as [
    number,
    number,
  ];
  return [open, close];
}

/** The bars that begin on this day, or in the week that begins with it, as they are at the moment `now`. Without those that have ended before `after`. */
function barsFrom(market: Market, interval: Interval, day: number, now: number, after = -Infinity): Bar[] {
  const isWeek = interval === '1W';
  const sessions = Array.from({ length: isWeek ? 7 : 1 }, (_, i) => sessionOf(market, day + i * DAY)).filter(
    (each) => each !== null && each[0] <= now,
  ) as Span[];
  if (!sessions.length) {
    return [];
  }
  if (isWeek || interval === '1D') {
    return [barOf(market, day, sessions, now)];
  }
  const [[open, close]] = sessions as [Span];
  const step = intervalMs(interval);
  const bars: Bar[] = [];
  const first = open + Math.max(0, Math.ceil((after - open) / step) - 1) * step;
  for (let time = first; time < close && time <= now; time += step) {
    bars.push(barOf(market, time, [[time, Math.min(time + step, close)]], now));
  }
  return bars;
}

/** With the price of every minute in it, so that no bar is higher than the longer one around it. */
function barOf({ priceAt }: Market, time: number, spans: readonly Span[], now: number): Bar {
  const prices = spans.flatMap(([from, to]) => {
    const end = Math.min(to, now);
    return [
      ...Array.from({ length: Math.ceil((end - from) / MINUTE) }, (_, i) => priceAt(from + i * MINUTE)),
      priceAt(end),
    ];
  });
  const [high, low] = prices.reduce(
    ([high, low], price) => [Math.max(high, price), Math.min(low, price)],
    [-Infinity, Infinity],
  );
  return { time, open: prices[0]!, high: high!, low: low!, close: prices.at(-1)! };
}

/** Intervals 1m, 5m, 1h, 1D and 1W. The last bar is the one that is open at `now`, or the last one before it. */
export function marketFeed(
  markets: readonly Market[],
  {
    now = NOW,
    delay = 0,
    tick = 0,
  }: {
    /** Default: Friday, 13 March 2026, 15:30 in New York. */
    readonly now?: number;
    /** Milliseconds until a page is there. */
    readonly delay?: number;
    /** Milliseconds between two prices. Default 0: there are none. */
    readonly tick?: number;
  } = {},
): Datafeed & { cut(symbol: string): void; heal(symbol: string): void } {
  let clock = now;
  let timer: ReturnType<typeof setInterval> | undefined;
  const live = new Set<LiveRequest & { readonly handlers: LiveHandlers }>();
  const isCut = new Set<string>();
  const marketOf = (symbol: string) => {
    const market = markets.find((each) => each.symbol === symbol);
    if (!market) {
      throw new Error(`There are no made-up prices of ${symbol}`);
    }
    return market;
  };
  /** Where the bars of a moment are, for `barsFrom`. */
  const dayOf = ({ timezone }: Market, interval: Interval, time: number) =>
    startOf(Math.floor(toZoned(time, timezone) / DAY) * DAY, interval === '1W' ? '1W' : '1D');

  const goOn = () => {
    const before = clock;
    clock += STEP;
    for (const { symbol, interval, handlers } of live) {
      if (isCut.has(symbol.id)) {
        continue;
      }
      const market = marketOf(symbol.id);
      const day = dayOf(market, interval, clock);
      const known = new Set(barsFrom(market, interval, day, before, before).map((bar) => JSON.stringify(bar)));
      // Two when one has ended, and none while the market is closed.
      for (const bar of barsFrom(market, interval, day, clock, before)) {
        if (!known.has(JSON.stringify(bar))) {
          handlers.onBar(bar);
        }
      }
    }
  };
  const tell = (symbol: string, how: 'onDisconnect' | 'onReconnect') => {
    for (const each of live) {
      if (each.symbol.id === symbol) {
        each.handlers[how]();
      }
    }
  };

  return {
    async resolveSymbol(symbol) {
      const { tickSize, timezone } = marketOf(symbol);
      return { id: symbol, name: symbol, tickSize, timezone, intervals: INTERVALS };
    },
    async getBars({ symbol, interval, before = Infinity, limit }, signal) {
      if (delay) {
        await wait(delay, signal);
      }
      const market = marketOf(symbol.id);
      const step = parseInterval(interval).unit === 'W' ? 7 * DAY : DAY;
      let bars: Bar[] = [];
      const first = dayOf(market, interval, Date.parse(market.since));
      for (
        let day = dayOf(market, interval, Math.min(clock, before));
        day >= first && bars.length < limit;
        day -= step
      ) {
        bars = [...barsFrom(market, interval, day, clock).filter(({ time }) => time < before), ...bars];
      }
      return bars.slice(-limit);
    },
    subscribeBars(request, handlers) {
      const own = { ...request, handlers };
      live.add(own);
      if (isCut.has(request.symbol.id)) {
        queueMicrotask(() => live.has(own) && isCut.has(request.symbol.id) && handlers.onDisconnect());
      }
      if (tick) {
        timer ??= setInterval(goOn, tick);
      }
      return () => {
        live.delete(own);
        if (live.size) {
          return;
        }
        clearInterval(timer);
        timer = undefined;
      };
    },
    cut(symbol) {
      isCut.add(symbol);
      tell(symbol, 'onDisconnect');
    },
    heal(symbol) {
      if (isCut.delete(symbol)) {
        tell(symbol, 'onReconnect');
      }
    },
  };
}

export const searchMarkets =
  (markets: readonly Market[]): SymbolSearch =>
  async (text) =>
    markets
      .filter(({ symbol, name }) => `${symbol} ${name}`.toLowerCase().includes(text.toLowerCase()))
      .map(({ symbol, name, exchange }) => ({ symbol, description: name, exchange }));
