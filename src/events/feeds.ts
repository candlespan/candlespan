import type { Clock } from '../clock.ts';
import type { Frame, ModuleChart } from '../module-types.ts';
import type { ChartState, Datafeed } from '../types.ts';
import type { ChartData } from './model.ts';
import type { Options } from './options.ts';
import { rangesOf } from './range.ts';
import { askSource, type Feed, type FeedState } from './source.ts';
import type { ChartEvent } from './types.ts';

export interface FeedsParts {
  readonly chart: Pick<ModuleChart, 'datafeed' | 'scope' | 'reportError'>;
  /** For waiting. It does not know the date. */
  readonly clock: Clock;
  /** Unix milliseconds. */
  readonly today: () => number;
  /** What it knows is another one. */
  changed(): void;
}

const NOTHING: FeedState = Object.freeze({
  events: Object.freeze([]),
  state: 'here',
  isLost: false,
  isSlow: false,
  isWithoutComing: false,
});

const sameKinds = (a: readonly string[], b: readonly string[]) =>
  a.length === b.length && a.every((kind) => b.includes(kind));

/**
 * Who is asked for the events of what the chart shows now. It gives nothing while the chart loads, and nothing of one symbol, account or
 * datafeed to another one.
 */
export class Feeds {
  private readonly parts: FeedsParts;
  private source: Options['source'] = [];
  private available: readonly string[] = [];
  private state: ChartState | null = null;
  private data: ChartData | null = null;
  private feed: {
    readonly feed: Feed;
    readonly of: string;
    readonly signal: AbortSignal;
    /** What `signal` calls. */
    readonly abort: () => void;
  } | null = null;
  /** How often the page has given a source, and with which datafeed it was last seen. */
  private given = 0;
  private seen: { readonly datafeed: Datafeed; readonly given: number } | null = null;
  private isTold = false;
  private isEnded = false;

  constructor(parts: FeedsParts) {
    this.parts = parts;
  }

  get now(): FeedState {
    if (!this.fits) {
      return NOTHING;
    }
    return (
      this.feed?.feed ??
      (Array.isArray(this.source) ? { ...NOTHING, events: this.source as readonly ChartEvent[] } : NOTHING)
    );
  }

  /** `isGiven`: the page has named the source, also if it is the same one. */
  setSource(source: Options['source'], available: readonly string[], isGiven: boolean): void {
    if (isGiven) {
      this.given++;
    }
    if (source !== this.source || !sameKinds(available, this.available)) {
      this.stop();
    }
    this.source = source;
    this.available = available;
    this.look();
  }

  setState(state: ChartState): void {
    this.state = state;
    this.look();
  }

  setChart(data: ChartData): void {
    this.data = data;
  }

  /** A frame was drawn. Asks for nothing in here. */
  drawn({ from, to }: Pick<Frame, 'from' | 'to'>): void {
    this.look();
    if (!this.fits) {
      return;
    }
    // Whatever order the page gives a datafeed and its source in: both are new until a frame has shown them.
    this.seen = { datafeed: this.parts.chart.datafeed(), given: this.given };
    this.isTold = false;
    if (!this.feed || to < from) {
      return;
    }
    const { needed, asked } = rangesOf(this.data!, from, to, this.parts.today());
    this.feed.feed.want(needed, asked);
  }

  reload(): void {
    if (this.feed) {
      this.feed.feed.retry();
    } else {
      this.parts.changed();
    }
  }

  end(): void {
    this.isEnded = true;
    this.stop();
  }

  private stop(): void {
    const { feed } = this;
    // First: a source can call back while it is stopped.
    this.feed = null;
    // The signal lives as long as the symbol is shown, and a page can give many sources meanwhile.
    feed?.signal.removeEventListener('abort', feed.abort);
    feed?.feed.end();
  }

  /** Bars of this symbol and interval are there, and the source belongs to the datafeed that they are from. */
  private get fits(): boolean {
    const { state, data, seen, given } = this;
    if (this.isEnded || !state || !data?.bars.length) {
      return false;
    }
    if (state.status !== 'ready' || state.info?.id !== data.symbol.id || state.interval !== data.interval) {
      return false;
    }
    if (!seen || seen.datafeed === this.parts.chart.datafeed() || seen.given !== given) {
      return true;
    }
    // The same id can be another company there, or another account.
    if (!this.isTold) {
      this.isTold = true;
      this.parts.chart.reportError(
        new Error(
          'The chart has another datafeed, so the events of the old one are not shown. Give those that belong to it with update({ source })',
        ),
      );
    }
    return false;
  }

  private look(): void {
    const { source, available, data, parts } = this;
    const { chart, clock, changed } = parts;
    if (!this.fits || Array.isArray(source) || !available.length) {
      return this.stop();
    }
    const { symbol, interval } = data!;
    const of = `${interval} ${symbol.timezone} ${symbol.id}`;
    if (this.feed?.of === of && !this.feed.signal.aborted) {
      return;
    }
    this.stop();
    const { signal } = chart.scope();
    if (signal.aborted) {
      return;
    }
    const feed = askSource({
      source: source as Exclude<typeof source, readonly ChartEvent[]>,
      symbolId: symbol.id,
      timezone: symbol.timezone,
      available,
      clock,
      report: chart.reportError,
      changed: () => this.feed?.feed === feed && changed(),
    });
    const abort = () => {
      feed.end();
      if (this.feed?.feed === feed) {
        this.feed = null;
      }
    };
    this.feed = { feed, of, signal, abort };
    signal.addEventListener('abort', abort, { once: true });
  }
}
