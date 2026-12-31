import type { Bar } from '../types.ts';
import { samePricesAndVolume } from '../same-bar.ts';
import { applyLiveBar, barUpTo, isLaterState, mergeBars, onlyCloses, placeBar, sameBar } from './bars.ts';
import { holeAfter, NO_HOLE, type Gap, type Hole } from './gap-repair.ts';

/**
 * Everything that is known about the bars of one load, in one place, also what the chart does not show yet while a gap is being filled.
 *
 * Who wins at a time that a page and the live stream both have: the page, because it was asked for after the last break of the stream.
 * But two things that the stream has said since that break win over it: the bar that the page ends with, which is still open, and a
 * correction, which is a bar that came after a newer one. A message that only repeats the one before it does not win over a state
 * that is provably later. Closed stays closed while the prices and the volume do.
 */
export class KnownBars {
  bars: Bar[] = [];
  private readonly said = new Map<number, Bar>(); // the last live message for each time
  private readonly late = new Map<number, 'corrected' | 'closed'>(); // what came after a newer bar since the last break
  private readonly repeats = new WeakSet<Bar>(); // messages that say the same as the one before them
  private readonly news = new Set<number>(); // times of the bars in order since the last break that were no repeats
  private since = Infinity; // time of the first bar in order since the last break
  private missing = NO_HOLE; // before live bars that no page had yet
  private stale = Infinity; // time of the first bar that the last page lacked: it can have changed since it was seen
  private readonly interval: number;

  constructor(interval: number) {
    this.interval = interval;
  }

  /** From now on changes do not reach whoever has the list. */
  detach(): void {
    this.bars = [...this.bars];
  }

  /** Live bars may have been missed, so a page that is asked for now is fresher than what has come until now. */
  broken(): void {
    this.since = Infinity;
    this.news.clear();
    this.late.clear();
  }

  /** Remembers the message. Returns the last one for the same time: a page may have corrected it since. */
  hear(bar: Bar): Bar | undefined {
    const before = this.said.get(bar.time);
    this.said.set(bar.time, bar);
    if (samePricesAndVolume(bar, before)) {
      this.repeats.add(bar);
    }
    return before;
  }

  /** The last bar again, or a newer one. */
  put(bar: Bar): 'replaced' | 'appended' | 'dropped' {
    this.since = Math.min(this.since, bar.time);
    const last = this.bars.at(-1);
    if (!this.repeats.has(bar)) {
      this.news.add(bar.time);
    } else if (last?.time === bar.time && isLaterState(last, bar)) {
      return 'replaced'; // a page has corrected it since
    }
    return applyLiveBar(this.bars, bar);
  }

  /** Other prices for a bar that is not the last one. Returns how many bars there are more now. */
  correct(bar: Bar): 0 | 1 {
    this.late.set(bar.time, 'corrected');
    // Before the oldest one it would hide a hole: older pages are asked for from the first bar on.
    return bar.time < this.bars[0]!.time ? 0 : placeBar(this.bars, bar);
  }

  /** Only the news that a bar is closed. */
  close(bar: Bar): void {
    if (!this.late.has(bar.time)) {
      this.late.set(bar.time, 'closed');
    }
    placeBar(this.bars, bar);
  }

  /** An older page is asked for now, so it is fresher than the corrections until now. */
  askOlder(): void {
    const first = this.bars[0]!.time;
    for (const time of this.late.keys()) {
      if (time < first) {
        this.late.delete(time);
      }
    }
  }

  prepend(page: readonly Bar[]): void {
    this.bars = [...page, ...this.bars];
    this.putLate(page[0]!.time, page.at(-1)!.time);
  }

  dropOldest(count: number): void {
    this.bars = this.bars.slice(count);
    this.forgetBefore(this.bars[0]!.time);
    if (this.stale < this.bars[0]!.time) {
      this.stale = Infinity;
    }
  }

  /** The next page has to go back to this time: a hole, or a bar that no page has confirmed. A hole that was let go counts again when its bars come back. */
  get unsure(): number {
    const hole = holeAfter(this.missing.after, this.missing.to, this.bars, this.interval);
    return Math.min(hole?.after ?? Infinity, this.stale);
  }

  /** The page of a gap. `known` is the time of the last bar from before it. */
  take({ connected, bars: page }: Gap, known = -Infinity): void {
    const [start, end] = [page[0]?.time ?? -Infinity, page.at(-1)?.time ?? -Infinity];
    const live = end >= this.since ? this.bars.find(({ time }) => time === end) : undefined;
    // Unconnected bars replace the loaded ones: keeping both would leave a silent gap. The same goes for history that
    // was rewritten further back than the pages go, for example after a split. The oldest closed bar in both tells: any
    // other may have been corrected alone.
    const byTime = new Map(this.bars.map((bar) => [bar.time, bar]));
    const shared = page.find(({ time }) => time < known && byTime.has(time) && this.late.get(time) !== 'corrected');
    const rewritten = shared !== undefined && !sameBar(shared, byTime.get(shared.time)!);
    // A price that stands still is worse than one bar in its last seen state. Dropping it would leave a silent gap.
    // Without a bar from before the gap nothing connects, but a page can have all bars that came live.
    const isWhole = connected || start <= (this.bars[0]?.time ?? -Infinity);
    if (isWhole && !rewritten) {
      this.bars = mergeBars(this.bars, page);
    } else {
      this.bars = [...page, ...this.bars.filter(({ time }) => time > end)];
      this.forgetBefore(start);
    }
    const isOld = live && !this.news.has(end) && isLaterState(page.at(-1)!, this.said.get(end)!);
    if (live && !isOld) {
      placeBar(this.bars, live);
    }
    this.putLate(start, end);
    if (end >= this.missing.to) {
      this.missing = NO_HOLE;
    }
    this.stale = end < known ? Math.min(this.stale, this.bars.find(({ time }) => time > end)!.time) : Infinity;
  }

  /** No page has said yet whether there are bars between `from` and the live one at `reach`. */
  lacks(from: number, reach: number): Hole | null {
    const hole = holeAfter(from, reach, this.bars, this.interval);
    if (hole) {
      this.missing = { after: Math.min(hole.after, this.missing.after), to: Math.max(hole.to, this.missing.to) };
    }
    return hole;
  }

  private putLate(from: number, to: number): void {
    for (const [time, news] of this.late) {
      const bar = this.said.get(time)!;
      if (time < from || time > to) {
        continue;
      }
      if (news === 'corrected' || onlyCloses(barUpTo(this.bars, time)!, bar)) {
        placeBar(this.bars, bar);
      }
    }
  }

  private forgetBefore(first: number): void {
    for (const time of this.said.keys()) {
      if (time < first) {
        this.said.delete(time);
      }
    }
    for (const time of this.late.keys()) {
      if (time < first) {
        this.late.delete(time);
      }
    }
    for (const time of this.news) {
      if (time < first) {
        this.news.delete(time);
      }
    }
  }
}
