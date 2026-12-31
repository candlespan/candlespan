import { intervalMs } from '../interval.ts';
import type { PageOfStream } from '../page-life.ts';
import { samePricesAndVolume } from '../same-bar.ts';
import { ChartError, type Bar, type Datafeed, type Interval, type LiveHandlers, type SymbolInfo } from '../types.ts';
import type { BarLoader, LoaderEvents, LoaderState } from './bar-loader.ts';
import { barUpTo, checkBar, countAfter, copyBar, jumpCheck, MAX_REJECTED, onlyCloses, sameBar } from './bars.ts';
import { fetchGap, tooEarly, type Gap, type Repair } from './gap-repair.ts';
import {
  datafeedError,
  historySource,
  justOpened,
  MAX_BEHIND,
  StalePage,
  type HistorySource,
} from './history-source.ts';
import { KnownBars } from './known-bars.ts';
import { RetryTimers } from './retry-timers.ts';
import { openSubscription } from './subscription.ts';
import { checkSymbol, copySymbol, notOffered } from './symbol.ts';
import { textFor } from './texts.ts';
import { inTime } from './time-limit.ts';

export type { BarLoader, LoaderEvents, LoaderState } from './bar-loader.ts';

type Task = 'history' | 'older' | 'repair' | 'behind' | 'recovery' | 'subscribe';

/** After so many requests for a gap that failed, the live bars are shown without it. */
const MAX_FAILED = 3;

export class Loader implements BarLoader {
  private readonly datafeed: Datafeed;
  private readonly events: LoaderEvents;
  private readonly page: PageOfStream;

  private name = '';
  private interval: Interval = '1D';
  private info: SymbolInfo | null = null; // the object of the datafeed
  private copy: SymbolInfo | null = null;
  private history: HistorySource | null = null; // of the current load, set once the symbol is resolved
  private all = new KnownBars(0);
  private list: readonly Bar[] = []; // those of `all`, but while a gap is being filled the ones from before it
  private state: LoaderState | null = null;

  // Aborting a controller is also what marks its late results as ignored.
  private controller = new AbortController();
  private older: AbortController | null = null;
  private repair: Repair | null = null;
  private unsubscribe: (() => void) | null = null;

  private readonly timers = new RetryTimers<Task>();

  private historyEnded = false;
  private disconnected = false;
  private checkGap = false;
  private jumped = jumpCheck(Infinity);
  private heardFrom = Infinity; // time of the first live bar of the subscription that was accepted
  private warned = false;
  private rejected = 0; // live bars in a row that could not be used
  private reported = false; // that they are rejected, until the price moves again
  private repairedAt = -Infinity; // when the last repair ended
  private lagging = false; // its page lacked a live bar, although it was asked for again
  private shortEnd = Infinity; // of the page of the last repair, if it lacked the last loaded bar
  private heard = false; // a live bar since the last gap that the datafeed told of
  private unproven = false; // the page of the last repair lacks the last bar, and no live one has come since the gap
  private dropped = Infinity; // time of the oldest bar that was let go
  private hole = Infinity; // time of the last bar before the rejected ones that are not loaded
  private destroyed = false;

  /** Without a page nothing tells that the device has slept, until a live bar comes. */
  constructor(datafeed: Datafeed, events: LoaderEvents, page: PageOfStream = { watch: () => () => {}, ran() {} }) {
    this.datafeed = datafeed;
    this.events = events;
    this.page = page;
  }

  get bars(): readonly Bar[] {
    return this.list;
  }

  get symbol(): SymbolInfo | null {
    return this.copy;
  }

  get resolved(): SymbolInfo | null {
    // There is no copy yet right after a load with a known symbol.
    return this.info?.id === (this.copy ?? this.info)?.id ? this.info : null;
  }

  get complete(): boolean {
    // The datafeed can have forgotten what the chart has let go, and that is not how history begins.
    return this.historyEnded && !this.list.slice(0, 1).some(({ time }) => time > this.dropped);
  }

  get olderFailed(): boolean {
    return this.timers.failed('older');
  }

  get retries(): boolean {
    return this.timers.failed('history');
  }

  load(symbol: string, interval: Interval, known?: SymbolInfo): void {
    const { controller: previous } = this;
    this.stop();
    // Destroyed before, or by code of the datafeed that stop() runs. That may also have started a newer load.
    if (this.destroyed || this.controller !== previous) {
      return;
    }
    this.name = symbol;
    this.interval = interval;
    this.info = known ?? null;
    this.copy = this.history = null;
    this.all = new KnownBars(intervalMs(interval));
    this.list = this.all.bars;
    this.historyEnded = this.disconnected = this.warned = this.reported = false;
    this.hole = this.shortEnd = this.dropped = Infinity;
    const controller = (this.controller = new AbortController());
    this.setState({ kind: 'loading' });
    void this.resolve(controller.signal, known);
  }

  needOlder(): void {
    this.askOlder();
  }

  /** `isNew`: the oldest bar came live, and no page has ended right before it. */
  private askOlder(isNew = false): void {
    if (this.destroyed || this.older || this.repair || this.historyEnded || !this.list.length) {
      return;
    }
    const older = (this.older = new AbortController());
    void this.loadOlder(older.signal, isNew);
  }

  dropOldest(count: number): void {
    if (this.destroyed || this.older || this.repair || this.historyEnded || count >= this.list.length) {
      return;
    }
    this.dropped = Math.min(this.dropped, this.list[0]!.time);
    this.all.dropOldest(count);
    this.list = this.all.bars;
    if (this.hole < this.list[0]!.time) {
      this.hole = Infinity; // a repair would go back to it
    }
    this.events.onBars(0);
  }

  retry(): void {
    // Nothing is loaded, and a first-page request in flight may never settle: start over.
    if (this.state?.kind === 'failed') {
      this.load(this.name, this.interval);
    }
  }

  destroy(): void {
    this.destroyed = true;
    this.stop();
  }

  private stop(): void {
    this.controller.abort();
    this.older?.abort();
    this.repair?.controller.abort();
    this.older = this.repair = null;
    this.timers.clear();
    const unsubscribe = this.unsubscribe;
    this.unsubscribe = null;
    unsubscribe?.();
  }

  private async resolve(signal: AbortSignal, known?: SymbolInfo): Promise<void> {
    if (signal.aborted) {
      return;
    }
    let info: SymbolInfo;
    try {
      info = await (known ?? inTime(this.datafeed, (own) => this.datafeed.resolveSymbol(this.name, own), signal));
    } catch (cause) {
      await null; // it may have thrown at once, and onError must not run before createChart has returned
      if (signal.aborted) {
        return;
      }
      this.timers.schedule('history', () => void this.resolve(signal));
      return this.fail(datafeedError(cause));
    }
    if (signal.aborted) {
      return;
    }
    this.timers.reset('history');
    const reason = checkSymbol(info);
    if (reason) {
      return this.fail(new ChartError('invalid-data', reason));
    }
    this.info = info;
    this.copy = copySymbol(info);
    if (!info.intervals.includes(this.interval)) {
      return this.fail(notOffered(info, this.interval));
    }
    this.history = historySource(this.datafeed, info, this.interval);
    await this.loadHistory(signal);
  }

  private fail(error: ChartError): void {
    const { signal } = this.controller;
    this.setState({ kind: 'failed', message: textFor(error) });
    if (!signal.aborted) {
      this.events.onError(error);
    }
  }

  private async loadHistory(signal: AbortSignal): Promise<void> {
    let page: Bar[];
    try {
      page = await this.history!.page(signal);
    } catch (error) {
      if (signal.aborted) {
        return;
      }
      this.timers.schedule('history', () => void this.loadHistory(signal));
      return this.fail(error as ChartError);
    }
    if (signal.aborted) {
      return;
    }
    this.list = this.all.bars = page;
    this.historyEnded = !page.length;
    if (page.length) {
      this.events.onBars(page.length);
    }
    this.subscribe(signal);
  }

  private async loadOlder(signal: AbortSignal, isNew: boolean): Promise<void> {
    let page: Bar[];
    const load = this.controller.signal;
    this.all.askOlder();
    try {
      page = await this.history!.page(signal, this.list[0]!.time);
    } catch (error) {
      if (signal.aborted) {
        return;
      }
      this.timers.schedule('older', () => void this.loadOlder(signal, isNew));
      this.events.onError(error as ChartError);
      return;
    }
    if (signal.aborted) {
      return;
    }
    this.timers.reset('older');
    this.older = null;
    const first = this.list[0]!.time;
    if (!page.length) {
      this.historyEnded = true;
    } else {
      this.all.prepend(page);
    }
    const hole = isNew && page.length ? this.all.lacks(page.at(-1)!.time, first) : null;
    this.list = this.all.bars;
    this.events.onBars(0);
    // The history may be some seconds late. Without a connection the next repair goes back to the hole.
    if (hole && !load.aborted && !this.disconnected && this.rejected < MAX_REJECTED) {
      this.startRepair(false, barUpTo(this.all.bars, first), false, page.at(-1)!.time);
    }
  }

  private subscribe(signal: AbortSignal): void {
    if (signal.aborted) {
      return;
    }
    const late = this.timers.failed('subscribe');
    this.checkGap = true;
    this.jumped = jumpCheck(intervalMs(this.interval));
    this.heardFrom = Infinity;
    this.disconnected = false;
    this.rejected = 0;
    this.lagging = this.heard = this.unproven = false;
    let unsubscribe: () => void;
    try {
      const handlers: LiveHandlers = {
        onBar: (bar) => {
          this.page.ran(); // after a sleep this starts the repair, and the bar waits for it
          if (!signal.aborted) {
            this.onBar(bar);
          }
        },
        onDisconnect: () => {
          this.disconnected = true;
          this.update();
        },
        onReconnect: () => {
          this.disconnected = this.heard = false;
          this.startRepair(this.rejected >= MAX_REJECTED);
        },
      };
      unsubscribe = openSubscription(this.datafeed, { symbol: this.info!, interval: this.interval }, handlers, signal);
    } catch (cause) {
      if (signal.aborted) {
        return;
      }
      this.timers.schedule('subscribe', () => this.subscribe(signal));
      this.update();
      if (!signal.aborted) {
        this.events.onError(datafeedError(cause));
      }
      return;
    }
    if (signal.aborted) {
      return unsubscribe();
    }
    const leave = this.page.watch((woke) => {
      if (woke) {
        this.repairUnannounced();
      }
    });
    this.unsubscribe = () => {
      leave();
      unsubscribe();
    };
    // Bars may have been missed while there was no subscription.
    if (late) {
      return this.startRepair();
    }
    // What traded between the page and the subscription shows with the first live bar. In a quiet market none may come
    // for days. The datafeed may have asked for a repair already.
    if (!this.repair) {
      this.timers.schedule('repair', () => this.heard || this.repairUnannounced());
    }
    this.update();
  }

  /** For a gap that the datafeed does not tell of. What it told of keeps the chart not live already. */
  private repairUnannounced(): void {
    if (this.disconnected || this.rejected >= MAX_REJECTED) {
      return;
    }
    this.heard = false;
    this.startRepair();
  }

  private onBar(incoming: Bar): void {
    const reason = checkBar(incoming);
    if (reason) {
      return this.reject(reason, () => this.events.onError(new ChartError('invalid-data', reason)));
    }
    const { signal } = this.controller;
    const bar = Object.freeze(copyBar(incoming));
    const before = this.all.hear(bar);
    const { repair, all } = this;
    const last = all.bars.at(-1);
    // The first one after a gap says nothing: the request for it knows that bars are missing.
    const jumped = this.jumped(bar, repair && repair.reach === undefined ? undefined : last);
    if (last && bar.time < last.time) {
      return this.takeLate(bar, last, before);
    }
    const newer = last !== undefined && bar.time > last.time;
    // Appending while disconnected would hide the gap from the next repair.
    if (this.disconnected && (newer || !last)) {
      return;
    }

    const recovers = this.rejected >= MAX_REJECTED && !this.disconnected;
    this.rejected = 0;
    this.unproven = false;
    const isFirst = !this.heard;
    this.heard = true;
    this.heardFrom = Math.min(this.heardFrom, bar.time);
    if (repair) {
      // The rejected or missed bars may have left a hole that the page on its way does not know of.
      if (recovers || jumped) {
        repair.outdated = true;
        all.broken();
      }
      // The bars from before a break prove nothing about it. Nor does the last one from before it, which many servers send once more.
      if (recovers || jumped || isFirst || repair.reach === repair.known) {
        repair.reach = bar.time;
      }
      this.put(bar);
      if (!signal.aborted && this.list === all.bars) {
        this.update();
      }
      return;
    }
    // Live data is back, and the rejected bars may have left a hole.
    if (recovers) {
      return this.startRepair(true, bar);
    }
    this.reported &&= this.disconnected;
    // One or two rejected bars are not worth a repair, now or at the next reconnect.
    if (!this.disconnected) {
      this.hole = Infinity;
    }
    // In a quiet market nearly every bar looks like one after a gap, and some histories never have the open one.
    if (newer && (this.checkGap || jumped)) {
      return this.startRepair(false, bar, this.lagging && !justOpened(bar));
    }
    this.checkGap = false;
    // The first page was empty, but this need not be the first bar of all: others may have traded since.
    if (!last) {
      this.historyEnded = false;
    }
    this.put(bar);
    // During subscribeBars there is no subscription yet; subscribe() reports the state afterwards.
    if (!signal.aborted && this.unsubscribe !== null) {
      this.update();
    }
    if (last || signal.aborted) {
      return;
    }
    // After the call of the datafeed, which may still be in `subscribeBars`, or go on with a reconnect.
    void Promise.resolve().then(() => signal.aborted || this.askOlder(true));
  }

  /** Over the last bar or after it, so that all bars before the last one stay. */
  private put(bar: Bar): void {
    const { all } = this;
    const from = Math.max(0, all.bars.length - 1);
    const change = all.put(bar);
    if (this.list === all.bars) {
      this.events.onBars(change === 'appended' ? 1 : 0, from);
    }
  }

  /**
   * A bar older than the last one goes to its place, but counts as rejected: it gives no new price, and after one with
   * a future time only such bars come. Nothing before the first accepted bar tells that the times of the stream are right.
   */
  private takeLate(bar: Bar, last: Bar, before: Bar | undefined): void {
    const { signal } = this.controller;
    this.rejectOld(bar, last, before !== undefined && sameBar(before, bar));
    if (signal.aborted || bar.time < this.heardFrom) {
      return;
    }
    const { all } = this;
    const isShown = this.list === all.bars;
    if (samePricesAndVolume(bar, before)) {
      // A page may have corrected these prices since they first came, so only that the bar is closed can be news.
      const loaded = barUpTo(all.bars, bar.time);
      if (!loaded || loaded.closed || !onlyCloses(loaded, bar)) {
        return;
      }
      all.close(bar);
      if (isShown) {
        this.events.onBars(0);
      }
      return;
    }
    const old = isShown && barUpTo(all.bars, bar.time)?.time !== bar.time ? [...all.bars] : [];
    if (all.correct(bar) && isShown) {
      this.events.onBars(1, 0, old);
    } else if (isShown && bar.time >= all.bars[0]!.time) {
      this.events.onBars(0);
    }
  }

  private rejectOld(bar: Bar, last: Bar, repeated: boolean): void {
    const [time, lastTime] = [bar, last].map((each) => new Date(each.time).toISOString());
    const reason = `time ${time} is before the last bar at ${lastTime}, check the unit and the timezone`;
    const warn = () => {
      if (!this.warned) {
        console.warn(
          `candlespan: got a live bar older than the last bar: ${reason}. If it corrects a closed bar, nothing is wrong`,
        );
      }
      this.warned = true;
    };
    const loaded = barUpTo(this.all.bars, bar.time);
    // Only the news that it is closed, which may well come after the next bar has opened.
    if (loaded && onlyCloses(loaded, bar)) {
      return;
    }
    // Some datafeeds send their last bars again with every update. Nothing is lost then.
    if (repeated || (loaded && sameBar(loaded, bar))) {
      return warn();
    }
    if (loaded && loaded.time < bar.time) {
      this.hole = Math.min(this.hole, loaded.time);
    }
    this.reject(reason, warn);
  }

  /** Single ones are reported by `report`. When it goes on, the shown price stands still. */
  private reject(reason: string, report: () => void): void {
    const { signal } = this.controller;
    this.rejected++;
    if (this.rejected === MAX_REJECTED) {
      this.update();
    }
    if (signal.aborted || this.reported) {
      return;
    }
    if (this.rejected < MAX_REJECTED) {
      return report();
    }
    this.reported = true;
    const message = `${MAX_REJECTED} live bars in a row were rejected, so the price stands still and the chart is not live.`;
    this.events.onError(new ChartError('invalid-data', `${message} The last one: ${reason}`));
  }

  /**
   * Starts over if a repair is already running. A recovery waits like a retry, and longer each time: a stream that
   * keeps changing between good and bad bars must not ask for history all the time.
   * `arrived` is the live bar that made it necessary. `atOnce` takes also a page that lacks it.
   * `last` is the time of the last bar from before the gap.
   */
  private startRepair(recovery = false, arrived?: Bar, atOnce = false, last = this.all.bars.at(-1)?.time): void {
    const { repair: running, older, all } = this;
    const controller = new AbortController();
    // What the one before it had is not lost.
    const reach = running?.reach === undefined ? arrived?.time : all.bars.at(-1)!.time;
    const known = running ? running.known : last;
    const repair: Repair = {
      controller,
      known,
      atOnce,
      reach,
      outdated: false,
      behind: 0,
      small: true,
      failed: running?.failed ?? 0,
    };
    this.repair = repair;
    if (!running) {
      all.detach();
    }
    all.broken();
    if (arrived) {
      all.put(arrived);
    }
    // One history request at a time; the chart asks for the older page again after the repair.
    this.older = null;
    this.timers.reset('older');
    this.timers.reset('repair');
    this.timers.reset('behind');
    // Only streams that turn bad again soon wait longer each time.
    if (!recovery || Date.now() - this.repairedAt > 10_000) {
      this.timers.reset('recovery');
    }
    this.checkGap = false;
    this.rejected = 0;
    // Only now, with the new one in place: the datafeed may listen to these signals, and call in here again.
    running?.controller.abort();
    older?.abort();
    if (controller.signal.aborted) {
      return;
    }
    this.update();
    const run = () => void this.runRepair(repair);
    if (recovery) {
      this.timers.schedule('recovery', run);
    } else {
      run();
    }
  }

  private async runRepair(repair: Repair): Promise<void> {
    const { all } = this;
    const { known } = repair;
    const { signal } = repair.controller;
    if (signal.aborted) {
      return;
    }
    repair.outdated = false;
    if (this.disconnected) {
      all.broken(); // what the stream has said until then is older than this page
    }
    // Without the live bars since the gap: a history that lacks those is not too old.
    const loaded = known === undefined ? [] : all.bars.filter(({ time }) => time <= known);
    const from = known === undefined ? undefined : Math.min(known, this.hole, all.unsure);
    // The bar that the last repair had to keep may be missing still, next to the open one.
    const least = loaded.at(loaded.at(-3)?.time === this.shortEnd ? -3 : -2)?.time;
    let gap: Gap;
    try {
      gap = await fetchGap(this.history!, known, signal, from, repair.small, least);
    } catch (error) {
      if (signal.aborted) {
        return;
      }
      repair.small = false; // a datafeed may fail for a small page only
      this.timers.schedule('repair', () => void this.runRepair(repair));
      // A price that stands still is worse than a hole in a chart that says it is not live.
      if (!(error instanceof StalePage) && ++repair.failed >= MAX_FAILED && this.list !== all.bars) {
        this.show();
      }
      if (!signal.aborted) {
        this.events.onError(error as ChartError);
      }
      return;
    }
    if (signal.aborted) {
      return;
    }
    this.repairedAt = Date.now();
    if (repair.outdated) {
      repair.small = true;
      repair.behind = 0;
      this.timers.reset('repair');
      this.timers.reset('behind');
      return this.timers.schedule('recovery', () => void this.runRepair(repair));
    }
    const end = gap.bars.at(-1)?.time ?? -Infinity;
    const short = known !== undefined && end < known; // it lacks the last loaded bar
    // An empty page is the start of a new listing.
    this.lagging = gap.bars.length > 0 && end < (repair.reach ?? -Infinity);
    if (short) {
      repair.small = false;
    }
    if ((short || (this.lagging && !repair.atOnce)) && repair.behind++ < MAX_BEHIND) {
      return this.timers.schedule('behind', () => void this.runRepair(repair));
    }
    this.repair = null;
    if (repair.reach !== undefined && this.rejected < MAX_REJECTED) {
      this.reported = false;
    }
    this.hole = Infinity;
    this.shortEnd = short ? end : Infinity;
    // Without a live bar since the gap nothing has told yet whether the page is too old. The next one does. Nor has the last one from
    // before the gap once more, if the page goes on after it.
    this.checkGap = !this.heard || (repair.reach === known && end > repair.reach!);
    all.take(gap, known);
    const hole = this.lagging ? all.lacks(Math.max(end, known ?? end), repair.reach!) : null;
    // "No older history" was about the old oldest bar. The bars that waited for an empty page are not history.
    if (gap.bars.length && all.bars[0]!.time !== loaded[0]?.time) {
      this.historyEnded = false;
    }
    // The market may have closed at another price meanwhile, and then no live bar corrects this one.
    this.unproven = !this.heard && (all.bars.at(-1)?.time ?? -Infinity) > end;
    const load = this.controller.signal;
    if (all.bars.length) {
      this.show();
    } else {
      this.list = all.bars;
      this.update();
    }
    // A page that is taken at once is one of a history that lacks each open bar, which was told when it did so first.
    const news = repair.atOnce ? null : hole;
    if ((short || news) && !load.aborted) {
      this.events.onError(tooEarly(short, news));
    }
    // Before the first live bar others may have traded, as in `onBar`.
    if (load.aborted || known !== undefined || gap.bars.length || !all.bars.length) {
      return;
    }
    this.historyEnded = false;
    this.askOlder(true);
  }

  /** All that is known. */
  private show(): void {
    const { signal } = this.controller;
    const before = this.list;
    const { bars } = this.all;
    this.list = bars;
    const appended = countAfter(bars, before.at(-1)?.time);
    // Of those from the first one on that is there now.
    const isFilled = bars.length - appended > countAfter(before, bars[0] && bars[0].time - 1);
    if (isFilled && before.length) {
      this.events.onBars(appended, 0, before);
    } else {
      this.events.onBars(appended);
    }
    if (!signal.aborted) {
      this.update();
    }
  }

  private update(): void {
    const connected = this.unsubscribe !== null && !this.disconnected && !this.repair;
    const live = connected && !this.unproven && this.rejected < MAX_REJECTED;
    this.setState(this.list.length ? { kind: 'ready', live } : { kind: 'empty' });
  }

  private setState(state: LoaderState): void {
    // States are small literals built in one key order.
    if (JSON.stringify(state) === JSON.stringify(this.state)) {
      return;
    }
    this.state = state;
    this.events.onState(state);
  }
}
