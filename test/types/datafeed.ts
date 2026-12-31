// Checked by `npm run check` and never run: every @ts-expect-error has to be an error, and nothing else may be one.
import type {
  Bar,
  BarsRequest,
  Chart,
  ChartError,
  Datafeed,
  LiveHandlers,
  LiveRequest,
  SymbolInfo,
} from '../../src/index.ts';

// --- what a datafeed gives may be a constant
const INTERVALS = ['1m', '1h', '1D'] as const;
declare const cache: readonly Bar[];
export const datafeed: Datafeed = {
  resolveSymbol: async (symbol) => ({
    id: symbol,
    name: symbol,
    tickSize: 0.01,
    timezone: 'UTC',
    intervals: INTERVALS,
  }),
  getBars: async () => cache,
  subscribeBars: () => () => {},
};

// --- whether a bar is closed
export const bar: Bar = { time: 0, open: 1, high: 1, low: 1, close: 1, closed: true };
// @ts-expect-error a word
export const word: Bar = { ...bar, closed: 'yes' };

// --- one written as a class: TypeScript gives the parameters of `implements` no types, so they have names
export class BrokerFeed implements Datafeed {
  async resolveSymbol(symbol: string): Promise<SymbolInfo> {
    return { id: symbol, name: symbol, tickSize: 0.01, timezone: 'UTC', intervals: ['1m'] };
  }
  async getBars({ symbol, interval, before = Infinity, limit }: BarsRequest, signal: AbortSignal): Promise<Bar[]> {
    signal.throwIfAborted();
    return symbol.intervals.includes(interval) ? cache.filter(({ time }) => time < before).slice(-limit) : [];
  }
  subscribeBars({ symbol, interval }: LiveRequest, handlers: LiveHandlers): () => void {
    handlers.onDisconnect();
    return () => console.log(symbol.id, interval);
  }
}

// --- the state is frozen, so writing into it would throw or do nothing
export function write({ state }: Chart): void {
  // @ts-expect-error `update` takes another one
  state.interval = '1h';
  // @ts-expect-error a list of the chart
  state.info?.intervals.sort();
  if (state.info) {
    // @ts-expect-error
    state.info.tickSize = 1;
  }
}

// --- what a datafeed threw, also in an app with the library of ES2020, as which test/package.ts compiles this
export const reason = (error: ChartError): unknown => error.cause;
