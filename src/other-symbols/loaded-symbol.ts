import { BarSnapshot } from '../bar-snapshot.ts';
import type { OtherSymbol } from '../module-types.ts';
import type { OthersChart, SymbolOwner } from '../other-rules.ts';
import { formatPrice } from '../scale/price-labels.ts';
import { translate } from '../text.ts';
import { countFirst } from '../time/count.ts';
import { startOf } from '../time/periods.ts';
import type { Bar, Datafeed, Interval, SymbolInfo } from '../types.ts';

type Loader = ReturnType<OthersChart['createLoader']>;
type State = Parameters<Parameters<OthersChart['createLoader']>[1]['onState']>[0];
type Missing = OtherSymbol['missing'];

/** What it says at one moment. */
interface Shown {
  readonly info: SymbolInfo | null;
  readonly bars: readonly Bar[];
  readonly state: State;
  readonly complete: boolean;
  readonly olderFailed: boolean;
  readonly interval: Interval;
  readonly missing: Missing;
}

const LOADING: State = { kind: 'loading' };
const BEHIND: State = { kind: 'failed', message: '' }; // `message` says it
/** So that it is rare, and never for the page that has just come. */
const MANY = 5000;
const NO_BARS: readonly Bar[] = Object.freeze([]);

function reaches({ bars: [oldest], state, complete, interval }: Omit<Shown, 'missing'>, time: number): boolean {
  if (complete || !oldest) {
    return complete || state.kind === 'empty';
  }
  // The first one also for a time that is no date, such as Infinity.
  return oldest.time <= time || startOf(oldest.time, interval) <= startOf(time, interval);
}

function missingAt(shown: Omit<Shown, 'missing'>, view: number): Missing {
  const { state, olderFailed } = shown;
  if (state.kind === 'loading') {
    return 'loading';
  }
  // Not to and fro with each try.
  return state.kind !== 'ready' || reaches(shown, view) ? null : olderFailed ? 'failed' : 'loading';
}

/** Its place among all of a chart. */
interface Place {
  gone(): void;
  /** It comes along after all. Returns the datafeed that the chart has now. */
  joins(): Datafeed;
}

/** One other symbol, with a loader of its own. */
export class LoadedSymbol implements OtherSymbol {
  readonly name: string; // as it was asked for
  readonly owner: SymbolOwner;
  follows: boolean; // the datafeed of the chart
  private behind = false; // the chart has gone to another datafeed and symbol without it
  private readonly chart: OthersChart;
  private readonly place: Place;
  private readonly loader: Loader;
  private readonly snapshot = new BarSnapshot();
  private feed: Datafeed;
  interval: Interval | null = null; // null: it waits for `load`, has no bars, and nothing that arrives counts
  private fresh = false; // `load` has to ask for the symbol again
  private known: SymbolInfo | null = null;
  private state: State = LOADING;
  private view = Infinity; // of the last `need`
  private told: Missing = 'loading'; // the last `missing` that the chart knows of
  private held: Shown | null = null;
  private removed = false;

  constructor(
    name: string,
    datafeed: Datafeed,
    follows: boolean,
    owner: SymbolOwner,
    chart: OthersChart,
    place: Place,
  ) {
    this.name = name;
    this.feed = datafeed;
    this.follows = follows;
    this.owner = owner;
    this.chart = chart;
    this.place = place;
    const ifItCounts = (act: () => void) => {
      if (this.interval && !this.removed) {
        act();
      }
    };
    this.loader = chart.createLoader(datafeed, {
      onBars: () => {
        this.snapshot.invalidate();
        ifItCounts(() => this.tell());
      },
      onReplace: () => {},
      onState: (state) =>
        ifItCounts(() => {
          this.state = state;
          this.tell();
        }),
      onError: (error) =>
        ifItCounts(() => {
          // One of an older page is no other state.
          if (this.now().missing !== this.told) {
            this.tell();
          }
          chart.report(owner, `${name}: ${error.message}`, error);
        }),
      oldestNeeded: () => this.view,
    });
  }

  /** The one that it has now, or gets with the next `load`. */
  get datafeed(): Datafeed {
    return this.feed;
  }

  get waits(): boolean {
    return !this.interval;
  }

  /**
   * Its name can be another company at the datafeed of the chart, so it has failed until somebody loads it again. It keeps its
   * own datafeed meanwhile, for a chart that goes back.
   */
  get isBehind(): boolean {
    return this.behind;
  }

  set isBehind(next: boolean) {
    if (this.behind === next) {
      return;
    }
    this.behind = next;
    this.tell();
  }

  get info(): SymbolInfo | null {
    return this.shown.info;
  }

  get bars(): readonly Bar[] {
    return this.shown.bars;
  }

  get status(): OtherSymbol['status'] {
    return this.shown.state.kind;
  }

  get live(): boolean {
    const { state } = this.shown;
    return state.kind === 'ready' && state.live;
  }

  get message(): string | null {
    const { state } = this.shown;
    if (state === BEHIND) {
      return translate(this.chart.language(), 'Not from the data source of the chart');
    }
    return state.kind === 'failed' ? translate(this.chart.language(), state.message) : null;
  }

  get missing(): Missing {
    return this.shown.missing;
  }

  // As fields, so that they work without their object.
  readonly format = (price: number): string => formatPrice(price, this.info?.tickSize, this.chart.language().locale);

  readonly reload = (datafeed?: Datafeed): void => {
    // From here on it is one of its own, whatever the chart gets.
    if (datafeed) {
      this.follows = false;
    }
    if (!this.behind || this.removed) {
      return this.reloadFrom(datafeed);
    }
    this.behind = false;
    this.startOver(datafeed ?? this.place.joins());
  };

  readonly remove = (): void => {
    if (this.removed) {
      return;
    }
    this.removed = true;
    this.state = { kind: 'empty' };
    this.place.gone();
    this.loader.destroy();
    this.chart.changed(this.owner);
  };

  load(interval: Interval): void {
    if (this.removed) {
      return;
    }
    if (this.fresh) {
      this.known = null;
    }
    this.interval = interval;
    const { fresh } = this;
    this.fresh = false;
    this.loader.load(this.name, interval, this.feed, fresh);
  }

  /** For another interval: it is empty until `load`. */
  clear(): void {
    // The loader goes on. Only so it still knows the symbol, and does not ask for it a second time.
    this.interval = null;
    this.state = LOADING;
    this.view = Infinity;
    this.tell();
  }

  reloadFrom(datafeed = this.feed): void {
    if (this.removed) {
      return;
    }
    this.feed = datafeed;
    if (!this.interval) {
      this.fresh = true;
    } else {
      if (this.state.kind !== 'ready') {
        this.known = null;
      }
      this.loader.reload(datafeed);
    }
  }

  /** Nothing of the datafeed before is seen until the new bars are there. */
  startOver(datafeed: Datafeed): void {
    if (this.removed) {
      return;
    }
    this.feed = datafeed;
    this.fresh = true;
    const { interval } = this;
    this.clear();
    if (interval) {
      this.load(interval);
    }
  }

  /**
   * After a frame: the time of the oldest bar of the chart that it has to reach, of the one that it is to load up to, and of the first one
   * that the chart has.
   */
  need(view: number, ask: number, first = ask): void {
    if (!this.interval || this.removed || this.behind) {
      return;
    }
    this.view = view;
    if (!reaches(this.now(), ask)) {
      this.loader.needOlder();
    } else {
      this.dropBefore(Math.min(ask, first));
    }
    if (this.now().missing !== this.told) {
      this.tell();
    }
  }

  /** The chart has let its oldest bars go, and nothing needs those of this symbol from before them. */
  private dropBefore(time: number): void {
    const { bars } = this.loader;
    const count = countFirst(bars.length, (i) => bars[i]!.time <= time) - 1;
    if (count >= MANY) {
      this.loader.dropOldest(count);
    }
  }

  /** Its bars begin no later than this bar of the chart, or there are no older ones. */
  reaches(time: number): boolean {
    return reaches(this.shown, time);
  }

  /** `missing` for a chart that begins at this bar. `missing` itself is that of the last `need`. */
  missingAt(view: number): Missing {
    return missingAt(this.shown, view);
  }

  /** From here to `letGo` everything that it says stays the same. */
  hold(): void {
    this.held = this.now();
  }

  letGo(): void {
    this.held = null;
  }

  /** Nobody hears of anything any more. */
  destroy(): void {
    this.removed = true;
    this.loader.destroy();
  }

  private get shown(): Shown {
    return this.held ?? this.now();
  }

  private now(): Shown {
    const { loader, interval, state } = this;
    const isKnown = interval !== null && !this.removed;
    if (isKnown && loader.symbol) {
      this.known = loader.symbol;
    }
    const isOn = isKnown && !this.behind;
    const shown = {
      info: this.known,
      bars: isOn ? this.snapshot.read(loader.bars) : NO_BARS,
      state: this.behind && !this.removed ? BEHIND : state,
      complete: isOn && loader.complete,
      olderFailed: isOn && loader.olderFailed,
      interval: interval ?? '1D',
    };
    return { ...shown, missing: this.removed ? null : missingAt(shown, this.view) };
  }

  private tell(): void {
    this.told = this.now().missing;
    this.chart.changed(this.owner);
  }
}
