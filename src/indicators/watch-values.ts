import type { Clock } from '../clock.ts';

/** What an indicator says about one bar. */
export interface IndicatorValues {
  /** When that bar opened, as in `Bar`. */
  readonly time: number;
  /** Whether that bar is over, also for each other symbol that the values come from. Until then the next price can change every one. */
  readonly closed: boolean;
  /** By plot: a number, the text of a mark, or null for none. As calculated for this bar, also if it is drawn at another one. */
  readonly values: Readonly<Record<string, number | string | null>>;
}

/** `back`: so many bars before the newest one that has values. Null: not shown, or nothing is calculated yet. */
export type ReadValues = (key: string, back: number) => IndicatorValues | null;

interface Watcher {
  readonly key: string;
  readonly listener: (values: IndicatorValues) => void;
  told: IndicatorValues | null;
  /** Bars before that one that were not closed when it heard of them. */
  open: readonly IndicatorValues[];
}

/** So many bars before the newest one can still wait for a price of another symbol. */
const LATEST = 2;

const isSame = (one: IndicatorValues, other: IndicatorValues) =>
  one.time === other.time &&
  one.closed === other.closed &&
  Object.keys(other.values).every((plot) => one.values[plot] === other.values[plot]);

/** Tells the page of new values, after the frame that has calculated them. */
export class WatchedValues {
  private readonly watchers = new Set<Watcher>();
  private stop: (() => void) | null = null;
  private round = 0; // another one after each `restart`

  constructor(
    /** Of the last frame, with the inputs of now. */
    readonly read: ReadValues,
    private readonly clock: Clock,
    private readonly report: (cause: unknown) => void,
  ) {}

  /** `listener` hears of the values of now, and then after each change. Never inside of this call. */
  watch(key: string, listener: Watcher['listener']): () => void {
    const watcher: Watcher = { key, listener, told: null, open: [] };
    this.watchers.add(watcher);
    this.changed();
    return () => void this.watchers.delete(watcher);
  }

  /** Something may have changed. Not at once: this can be inside of a frame, and the listeners are code of the page. */
  changed(): void {
    if (this.watchers.size) {
      this.stop ??= this.clock.after(0, () => this.tell());
    }
  }

  /** Another symbol or interval: no bar goes on where the last one ended. */
  restart(): void {
    this.round++;
    for (const watcher of this.watchers) {
      Object.assign(watcher, { told: null, open: [] });
    }
  }

  destroy(): void {
    this.stop?.();
    this.watchers.clear();
  }

  private tell(): void {
    this.stop = null;
    const { round } = this;
    for (const watcher of [...this.watchers]) {
      // A listener has taken the chart to another symbol. The next frame tells the others.
      if (round !== this.round) {
        return;
      }
      const { key, told } = watcher;
      const newest = this.read(key, 0);
      // For example after a call that has failed. The bar that was open can end meanwhile, and the next values say so.
      if (!newest) {
        continue;
      }
      const hasNext = told && newest.time > told.time;
      const known = hasNext ? [...watcher.open, told] : watcher.open;
      const before: IndicatorValues[] = [];
      for (let back = 1; known.length; back++) {
        const each = this.read(key, back);
        if (!each || each.time < known[0]!.time) {
          break;
        }
        // Many bars can come at once, and one that was open waits behind them.
        if (back <= LATEST || known.some(({ time }) => time === each.time)) {
          before.unshift(each);
        }
      }
      watcher.told = newest;
      watcher.open = before.filter(({ closed }) => !closed);
      // Many feeds never say that a bar has closed. The next one says it, and an alert waits for that.
      const news = before.filter((each) => !known.some((one) => isSame(each, one)));
      if (!(told && isSame(newest, told))) {
        news.push(newest);
      }
      // The listener can end it, or take the chart to another symbol.
      for (const each of news) {
        if (round === this.round && this.watchers.has(watcher)) {
          this.call(watcher, each);
        }
      }
    }
  }

  private call(watcher: Watcher, values: IndicatorValues): void {
    try {
      watcher.listener(values);
    } catch (cause) {
      this.report(cause);
    }
  }
}
