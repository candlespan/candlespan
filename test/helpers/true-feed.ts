import type { Bar, Datafeed, LiveHandlers, SymbolInfo } from '../../src/types.ts';
import type { numbers } from './numbers.ts';

const M = 60_000;

/** The bar of a minute has a new version with each change. Every second one changes only the volume. */
const barOf = (symbol: string, minute: number, version: number, closed = false): Bar => {
  const price = symbol.charCodeAt(0) * 1e8 + minute * 1000 + Math.floor(version / 2);
  return {
    time: minute * M,
    open: price,
    high: price,
    low: price,
    close: price,
    volume: version,
    ...(closed && { closed }),
  };
};

type Pick = ReturnType<typeof numbers>;

/** What is true for one symbol, and what a chart has to know of it because it was told. */
export class Truth {
  readonly symbol: string;
  readonly versions = new Map<number, number>(); // the newest one of each minute that has traded
  minute = 1000;
  /** At least this version is on a live chart. */
  readonly heard = new Map<number, number>();
  /** The chart has shown it, so it never goes back to an older one. */
  readonly shown = new Map<number, number>();
  readonly closed = new Map<number, number>(); // the version that the stream has called closed

  constructor(symbol: string, count: number) {
    this.symbol = symbol;
    this.minute = 1000 + count;
    for (let minute = 1001; minute <= this.minute; minute++) {
      this.versions.set(minute, 0);
    }
  }

  change(minute: number): void {
    this.versions.set(minute, (this.versions.get(minute) ?? -1) + 1);
    this.minute = Math.max(this.minute, minute);
  }

  bar(minute: number, version = this.versions.get(minute)!, closed = false): Bar {
    return barOf(this.symbol, minute, version, closed);
  }

  /** Without the last bars, if the history is late. */
  known(late: number): Map<number, number> {
    const all = [...this.versions].sort(([a], [b]) => a - b);
    return new Map(all.slice(0, all.length - late));
  }

  page(before: number, limit: number, late: number): Bar[] {
    const minutes = [...this.known(late).keys()].filter((minute) => minute * M < before);
    return minutes.slice(-limit).map((minute) => this.bar(minute));
  }
}

/** A server with one truth. Its history can be down, slow, late or broken, and its stream can lose what happens. */
export class TrueFeed implements Datafeed {
  mode: 'good' | 'down' | 'late' | 'broken' = 'good';
  isSlow = false;
  refuses = false; // new subscriptions
  isLate = false; // the last good answer for the newest page has lacked bars
  isConnected = true;
  isMute = false; // in silence
  subscriptions = 0;
  handlers: LiveHandlers | null = null;
  /** The last message for each minute of this subscription, for a stream that repeats itself. */
  readonly said = new Map<number, Bar>();
  private first = Infinity; // minute of the first bar of this subscription
  private readonly most: number; // bars in a page
  private readonly truths: Record<string, Truth>;
  private readonly pick: Pick;
  name = '';
  /** What was true when the newest page was asked for, without the bars that it lacked. The chart has to know it once it is live. */
  proof: ReadonlyMap<number, number> | null = null;
  private readonly corrected = new Set<number>(); // minutes that the stream has corrected since it said last that it was broken
  private readonly untold = new Set<number>(); // minutes that have changed while the stream worked, but the chart was not told, or drops it: from before the first bar of the subscription
  isBack = false; // the newest bar has come since the stream has lost some
  private lostFrom = Infinity; // minute of the last bar before the stream has lost some

  constructor(truths: Record<string, Truth>, pick: Pick) {
    this.truths = truths;
    this.pick = pick;
    this.most = pick(4, 40);
  }

  /** A load starts, and what was lost before it counts no more. */
  open(name: string): void {
    this.name = name;
    this.lostFrom = Infinity;
    this.untold.clear();
    this.proof = null;
  }

  get truth(): Truth {
    return this.truths[this.name]!;
  }

  resolveSymbol(name: string): Promise<SymbolInfo> {
    if (this.mode === 'down') {
      return Promise.reject(new Error('down'));
    }
    return Promise.resolve({ id: name, name, tickSize: 1, timezone: 'UTC', intervals: ['1m'] });
  }

  async getBars({
    symbol,
    before = Infinity,
    limit,
  }: {
    symbol: SymbolInfo;
    before?: number;
    limit: number;
  }): Promise<Bar[]> {
    const { mode } = this;
    const truth = this.truths[symbol.id]!;
    const late = before === Infinity && mode === 'late' ? this.pick(1, 4) : 0;
    const page = truth.page(before, Math.min(limit, this.most), late);
    if (before === Infinity) {
      const isGood = mode !== 'down' && mode !== 'broken';
      if (isGood) {
        this.isLate = late > 0;
      }
      this.proof = isGood ? truth.known(late) : null;
    }
    // With other prices in the oldest bar that both have, the page replaces all bars, and only the page counts.
    if (
      page.some((bar) => Math.floor(bar.volume! / 2) !== Math.floor((truth.shown.get(bar.time / M) ?? bar.volume!) / 2))
    ) {
      truth.closed.clear();
    }
    if (this.isSlow) {
      await new Promise((resolve) => setTimeout(resolve, this.pick(1, 9) * 400));
    }
    if (mode === 'down') {
      throw new Error('down');
    }
    if (mode === 'broken' && page.length) {
      page[0] = { ...page[0]!, close: NaN };
    }
    return page;
  }

  subscribeBars(_: unknown, handlers: LiveHandlers): () => void {
    if (this.refuses) {
      throw new Error('refused');
    }
    this.subscriptions++;
    this.handlers = handlers;
    this.said.clear();
    this.truth.closed.clear(); // after a reload only the page counts
    this.first = Infinity;
    this.corrected.clear();
    this.loses();
    if (!this.isConnected) {
      handlers.onDisconnect();
    }
    return () => {
      this.subscriptions--;
      if (this.handlers === handlers) {
        this.handlers = null;
      }
    };
  }

  /** The first minute whose last state the chart was not told, from this one on. */
  private firstLost(from: number): number {
    const { versions, heard } = this.truth;
    return Math.min(
      ...[...versions]
        .filter(
          ([minute, version]) => minute >= from && !this.untold.has(minute) && version > (heard.get(minute) ?? -1),
        )
        .map(([minute]) => minute),
    );
  }

  private loses(): void {
    this.lostFrom = Math.min(this.firstLost(this.lostFrom), this.truth.minute);
    this.isBack = false;
  }

  /** The chart is live, so what the page has proved is on it. */
  settled(until: number): void {
    if (!this.proof || !this.isConnected) {
      return;
    }
    const last = Math.max(...this.proof.keys());
    for (const [minute, version] of this.proof) {
      // A correction stays over the page. If a newer one was lost in silence, nobody can know, and the same goes for the newest bar.
      if (
        minute < this.lostFrom ||
        this.corrected.has(minute) ||
        this.untold.has(minute) ||
        (this.isMute && minute === last)
      ) {
        continue;
      }
      raise(this.truth.heard, minute, version);
    }
    // Once newer ones have come, nobody can know that a correction of the last one was lost in silence.
    this.lostFrom = this.firstLost(until > last ? last + 1 : last);
    this.proof = null;
  }

  /** A page was taken while the stream was down or silent: what is lost from now on begins at its last bar. */
  taken(until: number): void {
    if ((this.isConnected && !this.isMute) || !this.proof) {
      return;
    }
    const last = Math.max(...this.proof.keys());
    if (until < last) {
      return;
    }
    this.lostFrom = Math.max(this.lostFrom, last);
    this.proof = null;
  }

  /** Changes a bar, or adds one, and tells the chart if the stream works. */
  trade(minute: number, closed = false, told = true): void {
    this.truth.change(minute);
    if (this.isConnected && !this.isMute) {
      this.untold.add(minute);
    } else {
      this.untold.delete(minute);
    }
    if (told) {
      this.send(minute, closed);
    }
  }

  send(minute: number, closed = false): void {
    if (!this.handlers || !this.isConnected || this.isMute) {
      return;
    }
    const { truth } = this;
    const bar = truth.bar(minute, undefined, closed);
    if (minute === truth.minute) {
      this.first = Math.min(this.first, minute);
      this.isBack = true;
    } else {
      this.corrected.add(minute);
    }
    if (minute >= this.first) {
      this.untold.delete(minute);
      raise(truth.heard, minute, bar.volume!);
      if (closed) {
        truth.closed.set(minute, bar.volume!);
      }
      this.said.set(minute, bar);
    }
    this.handlers.onBar(bar);
  }

  repeat(minute: number): void {
    const bar = this.said.get(minute);
    if (bar && minute < this.truth.minute && this.isConnected && !this.isMute) {
      this.handlers?.onBar(bar);
    }
  }

  disconnect(): void {
    if (!this.isConnected) {
      return;
    }
    this.loses();
    this.isConnected = false;
    this.handlers?.onDisconnect();
  }

  reconnect(): void {
    if (this.isConnected) {
      this.loses();
    }
    this.isConnected = true;
    this.proof = null;
    this.corrected.clear();
    this.handlers?.onReconnect();
  }

  /** From now on nothing comes, and nothing tells of it. */
  mute(): void {
    this.loses();
    this.isMute = true;
  }
}

export function raise(versions: Map<number, number>, minute: number, version: number): void {
  versions.set(minute, Math.max(version, versions.get(minute) ?? 0));
}
