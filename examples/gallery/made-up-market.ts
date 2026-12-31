import type { Bar, Datafeed, LiveHandlers } from '@candlespan/core';

const STEPS = { '5s': 5000, '5m': 300_000 };
const cents = (price: number) => Math.round(price * 100) / 100;

/** At which prices somebody buys and sells now. At once, and then with every change, until the returned function is called. */
type Quotes = (symbolId: string, onQuote: (quote: { bid: number; ask: number }) => void) => () => void;

/** Always the same numbers from 0 to 1 for the same seed. */
function randomOf(seed: number): () => number {
  let state = seed;
  return () => {
    state = (state * 16_807) % 2_147_483_647;
    return state / 2_147_483_647;
  };
}

/**
 * A market without a network, with bars of 5 seconds that close while somebody looks, or of 5 minutes, which are some days. ACME and
 * ZETA have the same prices, and another smallest step. The market begins 1,000 bars before now, and there is nothing older.
 */
export function createMarket({
  seed,
  start,
  interval = '5s',
}: {
  seed: number;
  start: number;
  interval?: keyof typeof STEPS;
}): { datafeed: Datafeed; quotes: Quotes; stop(): void; go(): void } {
  const step = STEPS[interval];
  const random = randomOf(seed);
  const listeners = new Set<LiveHandlers>();
  const quoteListeners = new Set<() => void>();
  const next = (price: number, share = 1) => cents(Math.max(1, price * (1 + ((random() - 0.5) * share) / 400)));
  const now = () => Math.floor(Date.now() / step) * step;
  const barAt = (time: number, open: number): Bar => ({
    time,
    open,
    high: open,
    low: open,
    close: open,
    volume: 0,
    closed: false,
  });
  const withPrice = (bar: Bar, close: number): Bar => ({
    ...bar,
    close,
    high: Math.max(bar.high, close),
    low: Math.min(bar.low, close),
    volume: bar.volume! + Math.ceil(random() * 9),
  });

  let last = barAt(now() - 1000 * step, start);
  const bars: Bar[] = [];
  const goOn = (time: number) => {
    bars.push({ ...last, closed: true });
    last = barAt(time, last.close);
  };
  const catchUp = () => {
    while (last.time < now()) {
      for (let i = 0; i < 8; i++) {
        last = withPrice(last, next(last.close));
      }
      goOn(last.time + step);
    }
  };
  catchUp();

  const tick = () => {
    if (last.time < now()) {
      const from = bars.length;
      goOn(last.time + step);
      // A browser runs the timers of a hidden page as rarely as once a minute, so more bars can have closed.
      catchUp();
      for (const bar of bars.slice(from)) {
        for (const { onBar } of listeners) {
          onBar(bar);
        }
      }
    }
    // A longer bar has more of these moves, so they are smaller.
    last = withPrice(last, next(last.close, Math.sqrt(STEPS['5s'] / step)));
    for (const { onBar } of listeners) {
      onBar(last);
    }
    for (const tell of quoteListeners) {
      tell();
    }
  };
  let timer: ReturnType<typeof setInterval> | undefined;
  const market = {
    go() {
      if (timer) {
        return;
      }
      catchUp();
      timer = setInterval(tick, 300);
      // The chart asks for the bars that it has missed.
      for (const { onReconnect } of listeners) {
        onReconnect();
      }
    },
    stop() {
      clearInterval(timer);
      timer = undefined;
    },
  };
  market.go();

  return {
    ...market,
    quotes(_symbolId, onQuote) {
      const tell = () => onQuote({ bid: cents(last.close - 0.01), ask: cents(last.close + 0.01) });
      quoteListeners.add(tell);
      tell();
      return () => quoteListeners.delete(tell);
    },
    datafeed: {
      async resolveSymbol(symbol) {
        if (symbol !== 'ACME' && symbol !== 'ZETA') {
          throw new Error(`There are no made-up prices of ${symbol}`);
        }
        return {
          id: symbol,
          name: symbol,
          tickSize: symbol === 'ACME' ? 0.01 : 0.05,
          timezone: 'Etc/UTC',
          intervals: [interval],
        };
      },
      getBars: async ({ before }) => (before === undefined ? [...bars, last] : []),
      subscribeBars(_request, handlers) {
        listeners.add(handlers);
        return () => listeners.delete(handlers);
      },
    },
  };
}
