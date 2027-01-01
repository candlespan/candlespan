import type { Bar, Datafeed, Interval, SymbolInfo } from '../types.ts';
import type { BarLoader, LoaderEvents, LoaderState } from './loader.ts';

export interface SwitchingEvents extends LoaderEvents {
  /** All bars were replaced, and with them `symbol` and `complete`. The state follows at once. */
  onReplace(before: readonly Bar[]): void;
  /** The time that the bars of a reload have to reach back to. Infinity if the newest page is enough. */
  oldestNeeded(): number;
}

/** A loader that can also start over, or change its datafeed, behind the bars it shows. */
export interface ReloadingLoader extends Omit<BarLoader, 'load' | 'resolved' | 'retries'> {
  /** Clears the bars at once. A change of the interval alone does not ask for the symbol again, unless `fresh`. */
  load(symbol: string, interval: Interval, datafeed?: Datafeed, fresh?: boolean): void;
  reload(datafeed?: Datafeed): void; // keeps them, not live, until the new ones are there
}

// A price that is not live must not stay for long because history is slow.
const MAX_WAIT = 3000;
// Averages need bars before the ones in view: an EMA of 200 needs 1,600, and a page may have only 300.
const MAX_OLDER_PAGES = 8;

/** A reload that has its first page, but not yet all bars in view. */
interface Waiting {
  state: LoaderState;
  oldest: number | undefined; // time of its oldest bar
  olderPages: number;
  timer: ReturnType<typeof setTimeout>;
}

/**
 * Every load gets a loader of its own, so bars of two datafeeds never meet.
 * Any call out of here can run code of the host, which may call load, reload or destroy: the newest call wins.
 */
export class SwitchingLoader implements ReloadingLoader {
  private readonly create: (datafeed: Datafeed, events: LoaderEvents) => BarLoader;
  private readonly events: SwitchingEvents;
  private datafeed: Datafeed;
  private name = '';
  private interval: Interval = '1D';
  private readonly running = new Set<BarLoader>(); // not destroyed yet
  private newest: BarLoader;
  private shown: BarLoader; // another one than `newest` during a reload: destroyed, but its bars stay readable
  private source: Datafeed; // of `shown`
  private waiting: Waiting | null = null; // of `newest`
  private deadline: number | null = null; // for the bars shown, from the first page of the first reload behind them
  private state: LoaderState = { kind: 'loading' };
  private destroyed = false;

  constructor(
    create: (datafeed: Datafeed, events: LoaderEvents) => BarLoader,
    datafeed: Datafeed,
    events: SwitchingEvents,
  ) {
    this.create = create;
    this.datafeed = this.source = datafeed;
    this.events = events;
    this.newest = this.shown = this.open();
  }

  get bars(): readonly Bar[] {
    return this.shown.bars;
  }

  get symbol(): SymbolInfo | null {
    return this.shown.symbol;
  }

  get complete(): boolean {
    return this.shown.complete;
  }

  get olderFailed(): boolean {
    return this.shown.olderFailed;
  }

  load(symbol: string, interval: Interval, datafeed = this.datafeed, fresh = false): void {
    const known = !fresh && symbol === this.name && datafeed === this.datafeed ? this.newest.resolved : null;
    this.name = symbol;
    this.interval = interval;
    this.start(datafeed, false, known ?? undefined);
  }

  reload(datafeed = this.datafeed): void {
    this.start(datafeed, this.state.kind === 'ready');
  }

  needOlder(): void {
    this.shown.needOlder();
  }

  dropOldest(count: number): void {
    this.shown.dropOldest(count);
  }

  retry(): void {
    this.shown.retry();
  }

  destroy(): void {
    this.destroyed = true;
    this.stopWaiting();
    this.closeUnwanted();
  }

  private start(datafeed: Datafeed, behind: boolean, known?: SymbolInfo): void {
    if (this.destroyed) {
      return;
    }
    this.stopWaiting();
    this.datafeed = datafeed;
    const loader = (this.newest = this.open());
    // Said before the subscription closes: an old price must not look live.
    if (behind) {
      this.report({ kind: 'ready', live: false });
    } else {
      this.state = { kind: 'loading' };
    }
    this.closeUnwanted();
    if (!this.wanted(loader)) {
      return;
    }
    if (!behind) {
      this.shown = loader;
      this.source = datafeed;
      this.deadline = null;
    }
    loader.load(this.name, this.interval, known);
  }

  private open(): BarLoader {
    const loader = this.create(this.datafeed, {
      onBars: (appended, from, before) => {
        if (loader === this.shown) {
          this.events.onBars(appended, from, before);
        }
        // The bars of a reload come all at once, with onReplace.
        else {
          this.advance(loader);
        }
      },
      onState: (state) => this.onState(loader, state),
      onError: (error) => {
        // The bars first, as in a loader: a host that answers every error with a reload would never get them.
        this.advance(loader);
        if (this.wanted(loader)) {
          this.events.onError(error);
        }
      },
    });
    this.running.add(loader);
    return loader;
  }

  /** Not only the last one: a call from inside a report finds the loaders its caller has yet to close. */
  private closeUnwanted(): void {
    for (const loader of this.running) {
      if (this.wanted(loader)) {
        continue;
      }
      // First, because an abort listener may call back in and must still find it.
      loader.destroy();
      this.running.delete(loader);
    }
  }

  private onState(loader: BarLoader, state: LoaderState): void {
    if (!this.wanted(loader)) {
      return;
    }
    if (loader === this.shown) {
      return this.report(state);
    }
    // Good bars stay for a call that may work the next time. At another datafeed the name can be another symbol.
    if (state.kind === 'loading' || (state.kind === 'failed' && loader.retries && this.source === this.datafeed)) {
      return;
    }
    this.deadline ??= performance.now() + MAX_WAIT;
    this.waiting ??= {
      state,
      oldest: loader.bars[0]?.time,
      olderPages: 0,
      timer: setTimeout(() => this.replace(), this.deadline - performance.now()),
    };
    this.waiting.state = state;
    this.advance(loader);
  }

  /** Shows the bars of a reload, or asks for older ones if the chart shows some that are missing. */
  private advance(loader: BarLoader): void {
    const { waiting } = this;
    if (!waiting || !this.wanted(loader)) {
      return;
    }
    const oldest = loader.bars[0]?.time;
    if (oldest !== waiting.oldest) {
      waiting.olderPages++;
    }
    waiting.oldest = oldest;
    const needed = this.events.oldestNeeded();
    const covered = oldest === undefined || oldest <= needed;
    // Not only the timer: a host that reloads after every error clears it each time.
    const late = performance.now() >= this.deadline!;
    if (covered || late || loader.complete || loader.olderFailed || waiting.olderPages >= MAX_OLDER_PAGES) {
      this.replace();
    } else {
      loader.needOlder();
    }
  }

  private replace(): void {
    const { state } = this.waiting!;
    const loader = this.newest;
    const before = this.shown.bars;
    this.stopWaiting();
    this.deadline = null;
    this.shown = loader;
    this.source = this.datafeed;
    this.state = state;
    this.events.onReplace(before);
    if (this.wanted(loader)) {
      this.report(state);
    }
  }

  private stopWaiting(): void {
    clearTimeout(this.waiting?.timer);
    this.waiting = null;
  }

  private wanted(loader: BarLoader): boolean {
    return loader === this.newest && !this.destroyed;
  }

  private report(state: LoaderState): void {
    this.state = state;
    this.events.onState(state);
  }
}
