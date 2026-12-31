import type { Bar, Interval, SymbolInfo } from '../../src/types.ts';
import { coarse, generateBars } from './bars.ts';
import { numbers } from './numbers.ts';

/** What a layer is told, and what a test does with it. */
export interface ChartEvent {
  readonly name: string;
  readonly data: {
    readonly bars: readonly Bar[];
    readonly symbol: SymbolInfo;
    readonly interval: Interval;
    readonly complete: boolean;
    readonly waited: number;
    /** The bars before this one are those of the event before. */
    readonly changedFrom?: number;
  };
  /** Nobody needs the values of this one, as those of a hidden indicator. */
  readonly isSkipped: boolean;
}

const QUARTER = 900_000;
const symbol = { id: 'AAPL', name: 'Apple', tickSize: 0.01, timezone: 'America/New_York', intervals: [] };
const SYMBOLS: readonly SymbolInfo[] = [
  symbol,
  { ...symbol, timezone: 'UTC' },
  {
    ...symbol,
    hours: {
      week: { mon: ['09:30-16:00'], tue: ['09:30-12:00', '13:00-16:00'], wed: ['18:00-17:00'], fri: ['09:30-16:00'] },
    },
  },
];
/** The clocks of New York go forward and back in these weeks. */
const STARTS = [Date.UTC(2026, 2, 6), Date.UTC(2026, 9, 30), Date.UTC(2026, 11, 28)];

/** Prices of all kinds: fine ones and whole ones with many ties, some that stand still for a while, and some bars without a volume. */
function pricesOf(seed: number, start: number, pick: (from: number, to: number) => number): readonly Bar[] {
  const fine = generateBars(900, { seed, step: QUARTER, start });
  const all = seed % 2 ? coarse(fine) : fine;
  const [still, lost, end] = [pick(0, 800), pick(0, 800), pick(20, 90)];
  const { close } = all[still]!;
  return all.map(({ volume, ...bar }, i) => {
    const calm = i >= still && i < still + end ? { ...bar, open: close, high: close, low: close, close } : bar;
    return Object.freeze(i >= lost && i < lost + end ? calm : { ...calm, volume: volume! });
  });
}

/** All that can happen to the bars of a chart, in a random order. Those that stay are the same objects, as in a chart. */
export function* chartEvents(seed: number, count: number): Generator<ChartEvent> {
  const pick = numbers(seed + 1);
  let whole = pricesOf(seed, STARTS[seed % STARTS.length]!, pick);
  let [first, next] = [300, 300 + pick(0, 200)]; // of `whole`, those on the chart and the next one to come
  let bars = whole.slice(first, next);
  let [info, interval, complete] = [SYMBOLS[seed % SYMBOLS.length]!, '15m' as Interval, false];

  const other = (bar: Bar): Bar => {
    const close = pick(0, 9) ? bar.low + ((bar.high - bar.low) * pick(0, 100)) / 100 : bar.close + pick(-3, 3);
    const { volume = 100 } = bar;
    return Object.freeze({
      ...bar,
      close,
      high: Math.max(bar.high, close),
      low: Math.min(bar.low, close),
      volume: volume + pick(0, 90),
    });
  };
  /** Like the loader: with the next bar the one before is over. */
  const append = (): number => {
    const last = bars.at(-1);
    const isOver = !last || last.closed === true;
    if (!isOver) {
      bars[bars.length - 1] = Object.freeze({ ...(pick(0, 2) ? last : other(last)), closed: true });
    }
    if (next >= whole.length) {
      return bars.length;
    }
    bars.push(whole[next++]!);
    return bars.length - (isOver ? 1 : 2);
  };
  const replace = (at: number, by: (bar: Bar) => Bar = other): number => {
    if (at < 0 || !bars.length) {
      return 0;
    }
    bars[at] = Object.freeze(by(bars[at]!));
    return at;
  };
  const tick = () => replace(bars.length - 1);
  /** Undefined: nobody says what has changed. */
  const kinds: Readonly<Record<string, () => number | undefined>> = {
    close: () => replace(bars.length - 1, (bar) => ({ ...bar, closed: true })),
    batch: () => Math.min(...Array.from({ length: pick(2, 30) }, append)),
    late: () => replace(bars.length - 1 - pick(1, 3)),
    correction: () => replace(pick(0, Math.max(0, bars.length - 1))),
    insertion: () => {
      const at = pick(1, Math.max(1, bars.length - 1));
      const [before, after] = [bars[at - 1], bars[at]];
      if (!before || !after || after.time - before.time < 2) {
        return bars.length;
      }
      bars.splice(at, 0, Object.freeze({ ...other(before), time: Math.floor((before.time + after.time) / 2) }));
      return at;
    },
    older: () => {
      const from = Math.max(0, first - pick(1, 150));
      bars.unshift(...whole.slice(from, first));
      first = from;
      return 0;
    },
    complete: () => void (complete = !complete),
    'other prices of the same length': () => {
      whole = pricesOf(pick(1, 1000), STARTS[pick(0, 2)]!, pick);
      [first, next] = [100, 100 + bars.length];
      bars = whole.slice(first, next);
    },
    'few bars': () => {
      bars = bars.slice(0, pick(0, 3));
      first = next = 400;
      if (bars.length) {
        next += pick(0, 5);
      }
      bars = whole.slice(first, next);
    },
    'without volumes': () => void (bars = bars.map(({ volume: _, ...bar }) => Object.freeze(bar))),
    'the first ones go': () => void bars.splice(0, pick(1, 40)),
    'one comes and the first one goes': () => {
      append();
      bars.shift();
      return 0;
    },
    symbol: () => {
      info = SYMBOLS[pick(0, 2)]!;
      return bars.length;
    },
    interval: () => {
      interval = (['15m', '30m', '1D', '1W'] as const)[pick(0, 3)]!;
      return bars.length;
    },
    'nothing said': () => void tick(),
    'nothing new': () => bars.length,
  };
  const names = Object.keys(kinds);
  let shown: readonly Bar[] = [];
  for (let i = 0; i < count; i++) {
    const roll = pick(0, 9);
    const name = roll < 4 ? 'tick' : roll < 7 ? 'append' : names[pick(0, names.length - 1)]!;
    const changedFrom = name === 'tick' ? tick() : name === 'append' ? append() : kinds[name]!();
    const isSame = shown.length === bars.length && shown.every((bar, at) => bar === bars[at]);
    if (!isSame) {
      shown = Object.freeze(bars.slice());
    }
    yield {
      name,
      data: {
        bars: shown,
        symbol: info,
        interval,
        complete,
        waited: 0,
        ...(i && changedFrom !== undefined && { changedFrom }),
      },
      isSkipped: pick(0, 9) === 0,
    };
  }
}
