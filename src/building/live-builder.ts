import {
  applyLiveBar,
  checkBar,
  copyBar,
  isLaterState,
  MAX_REJECTED,
  mergeBars,
  repeatCheck,
  sameBar,
  sameBarAndVolume,
} from '../data/bars.ts';
import { NO_HOLE } from '../data/gap-repair.ts';
import { justOpened, StalePage } from '../data/history-source.ts';
import { samePricesAndVolume } from '../same-bar.ts';
import type { Bar } from '../types.ts';
import type { BarFeed } from './bar-feed.ts';

type Handlers = Parameters<BarFeed['subscribeBars']>[1];
type StartOf = (time: number) => number | null;

/** A request for the latest page. */
export interface Reload {
  live: Bar[]; // the live bars that may belong on top of the page
  before: ReadonlySet<Bar>; // those of them from before the request
  repeated: Set<Bar>; // those that only said the last state again since then
  known: number; // the page is stale when it ends before this small bar
  since: number; // only a live bar after this one tells that bars were missed
  least: number; // an earlier one: a page that reaches only this one is used when nothing newer comes
  seen: readonly Bar[]; // the newest small bars from before the last gap, as they were seen
}

/** So many closed periods can still be corrected. */
export const CORRECTABLE = 10;

/** Copies of the small bars in the newest periods, the oldest one first. */
export function newestPeriods(bars: readonly Bar[], startOf: StartOf, most: number): Bar[][] {
  const periods: Bar[][] = [];
  let start: number | null = null;
  for (let i = bars.length - 1; i >= 0; i--) {
    const own = startOf(bars[i]!.time);
    if (own !== start || !periods.length) {
      if (periods.length === most) {
        break;
      }
      periods.push([]);
      start = own;
    }
    periods.at(-1)!.push(copyBar(bars[i]!));
  }
  return periods.map((period) => period.reverse()).reverse();
}

/** Copies of the small bars in the newest period. */
const newestPeriod = (bars: readonly Bar[], startOf: StartOf): Bar[] => newestPeriods(bars, startOf, 1)[0] ?? [];

/**
 * Live state of one subscription. It keeps all small bars of the open period and emits the bar built from them,
 * also while a page loads: the loader puts what it got meanwhile on top of the page.
 * When some small bars may be missing it emits nothing and asks for a repair, until a page tells what they were.
 */
export class LiveBuilder implements Handlers {
  private readonly startOf: StartOf;
  private readonly build: (small: readonly Bar[]) => Bar;
  private readonly handlers: Handlers;
  private readonly onLate: (closed: boolean) => void;
  private readonly jumped: (bar: Bar, last: Bar | undefined) => boolean;

  private open: Bar[]; // small bars of the open period
  private closed: Bar[][] = []; // those of the periods before it, as far as none is missing
  private ahead: readonly Bar[] = []; // small bars of a page that the live ones have not come to yet
  // unchecked: no live bar yet, so some may have been missed since the page. broken: some are missing.
  // unproven: like unchecked, but the page lacked the newest one, so the loader counts as disconnected until a live bar.
  private state: 'unchecked' | 'unproven' | 'whole' | 'broken' | 'offline' = 'unchecked';
  private known: readonly Bar[]; // the newest small bars from before the last gap, of which only the last three count
  private waiting: Bar[] = []; // live bars since the gap
  private shortEnd = Infinity; // of the last page, if it lacked the newest small bar from before the gap
  private hole = NO_HOLE; // small bars that no page had yet: the loader sees only the built bar that lacks them
  private readonly reloads = new Set<Reload>(); // those that started after the last gap
  private late = 0; // small bars in a row that are older than the newest one
  private readonly repeats = repeatCheck(sameBarAndVolume);
  private rejected = 0; // bars in a row that the loader got only to reject them, as it counts them
  private first = Infinity; // time of the first built bar that the loader got
  // Whether a page that lacks a live bar is asked for again. In a quiet market nearly every bar looks like one after a
  // gap, and some histories never have the open one. So a gap that only a jump tells of does not wait for it each time.
  private patient = true;

  /**
   * `newest` are the periods at the end of the last latest page.
   * `onLate` is called when live bars are too old: of a closed period, or the third in a row in the open one.
   * `jumped` tells whether small bars were missed before one, given the newest one so far.
   */
  constructor(
    newest: readonly (readonly Bar[])[],
    startOf: StartOf,
    build: (small: readonly Bar[]) => Bar,
    handlers: Handlers,
    onLate: (closed: boolean) => void,
    jumped: (bar: Bar, last: Bar | undefined) => boolean,
  ) {
    this.known = newest.at(-1) ?? [];
    this.open = [...this.known];
    this.closed = newest.slice(0, -1).map((period) => [...period]);
    this.startOf = startOf;
    this.build = build;
    this.handlers = handlers;
    this.onLate = onLate;
    this.jumped = jumped;
  }

  onBar(incoming: Bar): void {
    // The loader reports it.
    if (checkBar(incoming) !== null) {
      return this.reject(incoming);
    }
    if (this.state !== 'offline' && this.startOf(incoming.time) !== null) {
      this.take(copyBar(incoming));
    }
  }

  onDisconnect(): void {
    this.state = 'offline';
    this.handlers.onDisconnect();
  }

  onReconnect(): void {
    this.state = 'broken';
    this.closed = [];
    this.known = newestThree(this.known, this.waiting);
    this.waiting = [];
    this.rejected = this.late = 0;
    this.patient = true;
    this.reloads.clear(); // a page requested before now may miss the bars of the gap
    this.handlers.onReconnect();
  }

  close(): void {
    this.state = 'offline';
    this.reloads.clear();
  }

  /** The next page has to begin before the period of this small bar. The loader goes back to its last bar without that. */
  get unsure(): number {
    const { after } = this.hole;
    const isOpen = after < Infinity && this.open[0] && this.startOf(after) === this.startOf(this.open[0].time);
    return isOpen ? Infinity : after;
  }

  startReload(): Reload {
    // A whole period has all its small bars, so a page only has to reach the first of them.
    const whole = this.state === 'whole';
    const live = whole ? this.open : this.waiting;
    // The bar that the last page lacked may be missing still, next to the open one.
    const previous = this.known.at(this.known.at(-3)?.time === this.shortEnd ? -3 : -2);
    const known = whole ? (live[0]?.time ?? -Infinity) : newest(this.known);
    const least = Math.min(known, previous?.time ?? known);
    // Stryker disable next-line UnaryOperator: no bar is after +Infinity either, and then the first one counts too.
    const since = whole ? -Infinity : known;
    const own = { known, since, least, seen: this.known };
    const reload = { live: [...live], before: new Set(live), repeated: new Set<Bar>(), ...own };
    this.reloads.add(reload);
    return reload;
  }

  /** Whether the page has to be asked for again, because a live bar proves it too old. */
  isBehind(reload: Reload, page: readonly Bar[]): boolean {
    return this.isShort(reload, page) || (this.patient && this.reloads.has(reload) && lacksLive(reload, page));
  }

  /** Whether the page lacks the newest small bar from before the last gap, but is still usable. */
  isShort(reload: Reload, page: readonly Bar[]): boolean {
    const end = newest(page);
    // While only older live bars come, no new price waits, and that small bar may be from the future.
    const older = reload.live.length > 0 && newest(reload.live) < reload.known;
    return this.reloads.has(reload) && end >= reload.least && end < reload.known && !older;
  }

  /**
   * Returns the latest page with the live bars that belong on top of it. Throws when the page is stale. `reached` is
   * where the history itself ends: another chart of the same symbol may have put its bars on the page.
   */
  finishReload(reload: Reload, page: readonly Bar[], reached = newest(page)): readonly Bar[] {
    const short = this.isShort(reload, page);
    if (!this.reloads.delete(reload)) {
      return page;
    }
    const end = newest(page);
    if (end < reload.known && !short) {
      throw new StalePage();
    }
    // A page is fresher than the live bars from before its request, unless it ends before one of them or is from a cache.
    const behind = newest([...reload.before]) > end;
    // Older periods are not in the page, and a single small bar would start an incomplete one.
    const first = page.length ? this.startOf(page[0]!.time)! : -Infinity;
    // It went back as far as it can.
    if (reached >= this.hole.to) {
      this.hole = NO_HOLE;
    }
    if (short || lacksLive(reload, page, reached)) {
      // Many servers send the last bar from before the gap once more, and the hole ends at the next one.
      const to = reload.live.find(({ time }) => time > reload.known)?.time ?? reload.known;
      this.hole = { after: Math.min(this.hole.after, reached), to: Math.max(this.hole.to, to) };
    }
    const inPage = new Map(page.map((bar) => [bar.time, bar]));
    const wins = (bar: Bar) => {
      const loaded = inPage.get(bar.time);
      if (behind || !loaded) {
        return true;
      }
      // The history can be behind a repeated bar, so that one loses only to a state that is provably later.
      if (reload.repeated.has(bar)) {
        return !isLaterState(loaded, bar);
      }
      return !reload.before.has(bar) || isLater(bar, loaded);
    };
    const onTop = reload.live.filter((bar) => wins(bar) && this.startOf(bar.time)! >= first);
    // A price that stands still is worse than one small bar in its last seen state.
    const kept = short ? reload.seen.filter((bar) => bar.time > end) : [];
    this.shortEnd = reached < newest(this.known) ? reached : Infinity;
    const bars = mergeBars(page, [...kept, ...onTop]);
    const whole = this.state === 'whole';
    const last = this.open.at(-1);
    let isNews = false;
    if (whole && last) {
      // The page may be ahead, while live bars from before its last one still arrive. Those are not late.
      const own = this.startOf(last.time);
      const small = bars.filter((bar) => bar.time <= last.time && this.startOf(bar.time) === own);
      const before = this.build(this.open);
      if (small.length) {
        this.open = small.map(copyBar);
      }
      // This page can begin after bars of the last one that are still to come.
      const older = this.ahead.filter((bar) => bar.time < bars[0]!.time);
      this.ahead = [...older, ...bars.map(copyBar)].filter((bar) => bar.time > last.time);
      isNews = !sameBarAndVolume(before, this.build(this.open));
    } else {
      this.open = newestPeriod(bars, this.startOf);
      this.ahead = [];
    }
    const openStart = this.open[0] ? this.startOf(this.open[0].time)! : -Infinity;
    // A page can be shorter than what the chart shows, and nothing is missing in between.
    const older = whole ? this.closed.flat().filter(({ time }) => time < bars[0]!.time) : [];
    this.closed = newestPeriods([...older, ...bars], this.startOf, CORRECTABLE + 1).filter(
      ([one]) => this.startOf(one!.time)! < openStart,
    );
    if (whole) {
      // The loader puts what it has got since the gap over the page, and that lacked what only the page has.
      const rest = this.ahead.filter((bar) => this.startOf(bar.time) === openStart);
      if (isNews && this.rejected < MAX_REJECTED) {
        this.emit([...this.open, ...rest]);
      }
      return bars;
    }
    this.known = bars.slice(-3).map(copyBar);
    this.patient = !lacksLive(reload, page, reached);
    // Without a live bar nothing has told yet whether the page is too old. The next one does. Nor has the last one from before the gap
    // once more, if the page goes on after it.
    const heard = newest(this.waiting);
    const checked = this.waiting.length > 0 && (heard !== reload.since || heard === newest(bars));
    this.waiting = [];
    if (this.state === 'offline') {
      return bars;
    }
    if (checked || !page.length) {
      this.state = 'whole';
    } else if (this.state === 'broken') {
      this.state = 'unchecked';
    }
    // The loader has got no live bar since the gap. Without this one it would check the next period again.
    // It got the bad ones too: after three of them the price stands still, and the next good one asks for a repair.
    if (checked && this.rejected < MAX_REJECTED) {
      this.emit();
    }
    return bars;
  }

  /**
   * The history lacks the newest small bar from before the gap. Without a live bar since then the price is not live until
   * one comes: the market may have closed at another one meanwhile.
   */
  doubt(): void {
    if (this.state !== 'unchecked') {
      return;
    }
    this.state = 'unproven';
    this.handlers.onDisconnect();
  }

  /** Does nothing after finishReload. */
  cancelReload(reload: Reload): void {
    this.reloads.delete(reload);
  }

  /**
   * The live bars are at `time` now, and what a page had before that comes with them. Returns the open period if they leave
   * it and the page had more of it: the loader has it only as the live bars were.
   */
  private reach(time: number): Bar[] | null {
    const reached = this.ahead.filter((bar) => bar.time < time);
    this.ahead = this.ahead.filter((bar) => bar.time > time);
    if (!reached.length) {
      return null;
    }
    const { open } = this;
    const periods = newestPeriods([...this.open, ...reached], this.startOf, CORRECTABLE + 1);
    this.closed = [...this.closed, ...periods.slice(0, -1)].slice(-CORRECTABLE);
    this.open = periods.at(-1)!;
    const left = periods[0]!;
    return left.length > open.length && this.startOf(left[0]!.time) !== this.startOf(time) ? left : null;
  }

  private take(incoming: Bar): void {
    const repeated = this.repeats(incoming);
    const broken = this.state === 'broken';
    const left = broken ? null : this.reach(incoming.time);
    const last = this.open.at(-1);
    // A page can have corrected it since it was first said.
    const isOld = repeated && last?.time === incoming.time && isLaterState(last, incoming);
    const bar = isOld ? copyBar(last) : incoming;
    const jumped = this.jumped(bar, broken ? this.waiting.at(-1) : last);
    // It is no correction, so a page that loads can have a later state.
    const isKnown = repeated || this.isLoaded(bar);
    for (const reload of this.reloads) {
      const there = reload.live.find(({ time }) => time === bar.time);
      const isSince = there !== undefined && !reload.before.has(there);
      if (repeated && isSince) {
        continue; // news stays news
      }
      reload.live = withBar(reload.live, bar);
      // A loaded state that takes news back is news too.
      if (isKnown && (!isSince || reload.repeated.has(there))) {
        reload.repeated.add(bar);
      }
    }
    if (jumped) {
      this.reloads.clear(); // a page requested before now may miss them too
      return this.askForRepair(bar);
    }
    if (broken) {
      this.waiting = withBar(this.waiting, bar);
      return;
    }
    const unproven = this.state === 'unproven';
    if ((this.state === 'unchecked' || unproven) && bar.time !== last?.time) {
      return this.askForRepair(bar);
    }
    this.state = 'whole';
    // Some datafeeds send their last bars again with every update. Nothing is lost then.
    if (isKnown && last && bar.time < last.time) {
      return;
    }
    const [start, openStart] = [this.startOf(bar.time)!, last ? this.startOf(last.time)! : -Infinity];
    const isWaiting = this.late >= MAX_REJECTED;
    this.late = last && bar.time < last.time ? this.late + 1 : 0;
    if (start < openStart) {
      return this.takeLate(bar, start, openStart);
    }
    if (left && this.rejected < MAX_REJECTED) {
      this.handlers.onBar(this.build(left));
    }
    if (!this.late && this.rejected >= MAX_REJECTED) {
      // Some of the rejected bars may belong into the open one, and a page from before them has a hole too.
      this.reloads.clear();
      this.patient = true;
      return this.askForRepair(bar);
    }
    // The loader has not got the last corrections, and nobody would tell it of them after this one.
    if (isWaiting && start > openStart) {
      this.emit();
    }
    if (last && start > openStart) {
      this.closed = [...this.closed, this.open].slice(-CORRECTABLE);
    }
    this.open = withBar(start > openStart ? [] : this.open, bar);
    this.known = newestThree(this.known, [bar]);
    // The newest small bar gives the price. It stands still while only earlier ones arrive.
    if (this.late >= MAX_REJECTED) {
      this.onLate(false);
      return this.countLate({ ...bar, time: openStart - 1 }, openStart);
    }
    this.rejected = 0;
    if (unproven) {
      this.handlers.onReconnect();
    }
    this.emit();
  }

  private emit(small = this.open): void {
    const built = this.build(small);
    this.first = Math.min(this.first, built.time);
    this.handlers.onBar(built);
  }

  /** Also when the news is that it has closed: a newer small bar has said that already. */
  private isLoaded(bar: Bar): boolean {
    return [...this.closed, this.open].some((small) => small.some((known) => samePricesAndVolume(bar, known)));
  }

  /**
   * A small bar of a closed period. The loader puts a built bar to its place, and counts it if its prices are others. It
   * drops what is older than the first one that it has got.
   */
  private takeLate(bar: Bar, start: number, openStart: number): void {
    const at = start < this.first ? -1 : this.closed.findIndex(([first]) => this.startOf(first!.time) === start);
    if (at < 0) {
      this.onLate(true);
      return this.countLate(bar, openStart);
    }
    const small = this.closed[at]!;
    const before = this.build(small);
    this.closed[at] = withBar(small, bar);
    // It is on top of the page that loads.
    if (this.reloads.size) {
      return;
    }
    const now = this.build(this.closed[at]);
    if (!sameBar(before, now)) {
      return this.reject(now);
    }
    if (!sameBarAndVolume(before, now)) {
      this.handlers.onBar(now);
    }
    this.countLate(bar, openStart);
  }

  /**
   * The loader rejects and counts what is older than its last bar. It may not have that one while a page loads.
   * It also puts such a bar to its place, but none from before its first live bar. A small one must not get between the
   * built ones, so it is moved back to there.
   */
  private countLate(bar: Bar, openStart: number): void {
    if (!this.reloads.size) {
      this.reject({ ...bar, time: Math.min(bar.time, openStart - 1) - Math.max(0, openStart - this.first) });
    }
  }

  private reject(bar: Bar): void {
    this.rejected++;
    this.handlers.onBar(bar);
  }

  private askForRepair(bar: Bar): void {
    this.patient ||= justOpened(bar);
    this.state = 'broken';
    this.closed = [];
    this.known = newestThree(this.known, this.waiting);
    this.rejected = this.late = 0;
    this.waiting = [bar];
    this.handlers.onDisconnect();
    // The chart may have unsubscribed.
    if (this.state === 'broken') {
      this.handlers.onReconnect();
    }
  }
}

function newest(bars: readonly Bar[]): number {
  return bars.at(-1)?.time ?? -Infinity;
}

function newestThree(known: readonly Bar[], later: readonly Bar[]): readonly Bar[] {
  return mergeBars(known, later).slice(-3);
}

/** What came between the page and the first live bar since the gap is missing. */
function lacksLive({ live, since, least }: Reload, page: readonly Bar[], end = newest(page)): boolean {
  // An empty page is the start of a new listing, and finishReload throws for a stale one.
  const first = live.find(({ time }) => time > since) ?? live[0];
  return page.length > 0 && end >= least && end < (first?.time ?? -Infinity);
}

/**
 * Whether `bar` is proven to be the later state of the two: while a bar is open, its range and its volume only grow, and
 * closed is the end. Without such a proof the close can still differ, and the page was asked for later.
 */
function isLater(bar: Bar, other: Bar | undefined): boolean {
  if (!other) {
    return true;
  }
  if (bar.high < other.high || bar.low > other.low || (bar.volume ?? Infinity) < (other.volume ?? 0)) {
    return false;
  }
  if (bar.closed && !other.closed) {
    return true;
  }
  return bar.high > other.high || bar.low < other.low || (bar.volume ?? 0) > (other.volume ?? Infinity);
}

/** The live bar replaces the one with the same time, also an earlier one that it corrects. */
function withBar(bars: Bar[], bar: Bar): Bar[] {
  return applyLiveBar(bars, bar) === 'dropped' ? mergeBars(bars, [bar]) : bars;
}
