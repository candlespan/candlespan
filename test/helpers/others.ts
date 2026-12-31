import type { ChartModule, Frame, OtherSymbol } from '../../src/module-types.ts';
import { otherSymbols, pricesAt } from '../../src/other-symbols.ts';
import type { Bar, Datafeed, Interval, SymbolInfo } from '../../src/types.ts';
import { bar, generateBars } from './bars.ts';

type Live = Parameters<Datafeed['subscribeBars']>[1];

const STEP: Partial<Record<Interval, number>> = { '1m': 60_000, '1h': 3_600_000, '1D': 86_400_000 };
const END = Date.UTC(2026, 5, 1);

/** Knows every symbol but NONE, each with prices of its own and 1,500 bars of an interval. No Node imports: a browser test page imports this file. */
export class ManyFeed implements Datafeed {
  /** Every call, "SPX: bars latest". Feeds can share one. */
  readonly log: string[];
  /** One per subscription that has not ended, by its symbol. */
  readonly live = new Map<string, Live[]>();
  /** Runs before each answer, with what is in `log` of it: it can wait or throw. */
  answers: (call: string) => unknown = () => {};
  /** How many bars a page of this symbol has. Default: 300. */
  readonly pages: Record<string, number> = {};
  private readonly history = new Map<string, Bar[]>();

  constructor(log: string[] = []) {
    this.log = log;
  }

  async resolveSymbol(symbol: string): Promise<SymbolInfo> {
    await this.asked(`${symbol}: resolve`);
    if (symbol === 'NONE') {
      throw new Error('Unknown symbol');
    }
    return { id: symbol, name: symbol, tickSize: 0.01, timezone: 'Etc/UTC', intervals: ['1m', '1h', '1D'] };
  }

  async getBars({
    symbol,
    interval,
    before,
  }: {
    symbol: SymbolInfo;
    interval: Interval;
    before?: number;
  }): Promise<Bar[]> {
    await this.asked(`${symbol.id}: bars ${before === undefined ? 'latest' : 'older'}`);
    return this.barsOf(symbol.id, interval)
      .filter(({ time }) => before === undefined || time < before)
      .slice(-(this.pages[symbol.id] ?? 300));
  }

  subscribeBars({ symbol, interval }: { symbol: SymbolInfo; interval: Interval }, handlers: Live): () => void {
    this.log.push(`${symbol.id}: subscribe`);
    const all = this.live.get(symbol.id) ?? [];
    this.live.set(symbol.id, [...all, handlers]);
    // Or a chart asks for a second page after a second, as in a quiet market.
    void Promise.resolve().then(() => handlers.onBar(this.barsOf(symbol.id, interval).at(-1)!));
    return () => {
      this.log.push(`${symbol.id}: unsubscribe`);
      this.live.set(
        symbol.id,
        this.live.get(symbol.id)!.filter((each) => each !== handlers),
      );
    };
  }

  barsOf(symbol: string, interval: Interval): Bar[] {
    const key = `${symbol} ${interval}`;
    const step = STEP[interval]!;
    const seed = [...symbol].reduce((sum, letter) => sum * 31 + letter.charCodeAt(0), 7);
    const bars = this.history.get(key) ?? generateBars(1500, { start: END - 1500 * step, step, seed });
    this.history.set(key, bars);
    return bars;
  }

  /** From now on this symbol has these bars, or bars that end like its others and have only these closes. */
  has(symbol: string, interval: Interval, prices: readonly number[] | Bar[]): void {
    const step = STEP[interval]!;
    const bars = prices.map((each, i) =>
      typeof each === 'number' ? bar(END - (prices.length - i) * step, each) : each,
    );
    this.history.set(`${symbol} ${interval}`, bars);
  }

  /** The next price of the last bar. */
  price(symbol: string, interval: Interval, close: number): void {
    const last = this.barsOf(symbol, interval).at(-1)!;
    this.live
      .get(symbol)!
      .at(-1)!
      .onBar({ ...last, close, high: Math.max(last.high, close), low: Math.min(last.low, close) });
  }

  private async asked(call: string): Promise<void> {
    this.log.push(call);
    await this.answers(call);
  }
}

/** A module that loads these symbols, each with its datafeed or that of the chart, and has a layer that draws nothing. */
export function loads(symbols: Record<string, Datafeed | undefined>, name = 'loads') {
  const loaded: Record<string, OtherSymbol> = {};
  const updates: { close: number; others: Record<string, number> }[] = []; // the last close, and how many bars each symbol has
  const module: ChartModule = {
    name,
    attach(chart) {
      for (const [symbol, datafeed] of Object.entries(symbols)) {
        loaded[symbol] = chart.loadSymbol(otherSymbols, symbol, datafeed);
      }
      chart.main.addLayer({
        update: ({ bars }) => {
          const others = Object.entries(loaded).map(([symbol, other]) => [symbol, other.bars.length] as const);
          updates.push({ close: bars.at(-1)!.close, others: Object.fromEntries(others) });
        },
        draw() {},
      });
    },
  };
  return Object.assign(module, { loaded, updates });
}

/** A line of another symbol, where its percentage stands. `seen` has the frame of the last draw, and what the layer was told. */
export function otherLine(
  symbol = 'SPX',
  { own = false, color = '#ff00ff', name = 'other-line', label = false, fails = false } = {},
) {
  const seen = {
    frame: null as Frame | null,
    draws: 0,
    last: null as number | null,
    loaded: null as OtherSymbol | null,
  };
  const module: ChartModule = {
    name,
    attach(chart) {
      const other = (seen.loaded = chart.loadSymbol(otherSymbols, symbol));
      let price: ReturnType<typeof pricesAt> = () => null;
      const pane = own ? chart.addPane({ format: other.format }) : chart.main;
      pane.addLayer({
        update({ bars, interval, symbol: { timezone } }) {
          price = pricesAt(bars, other.bars, { interval, timezone });
          seen.last = price(bars.length - 1);
        },
        draw(painter, frame) {
          seen.frame = frame;
          seen.draws++;
          const { from, to, x, y } = frame;
          painter.line(
            Array.from({ length: to - from + 1 }, (_, i) => [x(from + i), y(price(from + i) ?? NaN)]).flat(),
            2,
            color,
          );
          if (label && seen.last !== null) {
            painter.axisLabel(seen.last, other.format(seen.last), color);
          }
        },
        other: {
          symbol: other,
          price(index) {
            if (fails) {
              throw new Error('no price');
            }
            return price(index);
          },
        },
      });
    },
  };
  return Object.assign(module, { seen });
}
