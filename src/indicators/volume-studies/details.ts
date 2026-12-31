import type { Clock } from '../../clock.ts';
import { samePricesAndVolume } from '../../same-bar.ts';
import { because } from '../../tell-page.ts';
import type { Bar } from '../../types.ts';
import type { Spans } from './profile.ts';
import type { Data, Range } from './ranges.ts';
import { readAnswer } from './read-detail.ts';
import type { VolumeSource } from './types.ts';

/** Milliseconds. */
const [STEADY, LIMIT, AGAIN] = [150, 10_000, 60_000];
const [BATCH, AT_ONCE] = [500, 2];
/** Bars that a study asks for at most, its newest, and entries that are kept. */
const [MOST_BARS, MOST_ENTRIES] = [5000, 100_000];

interface Known {
  /** As it was asked for. The answer is of no other one, whatever has changed in it. */
  readonly bar: Bar;
  /** Null: the source has none. */
  readonly spans: Spans | null;
  /** When it can be asked for again. Never, if the source has said that it has nothing. */
  readonly until: number;
}

const sizeOf = (spans: Spans | null | undefined) => (spans?.spans.length ?? 0) / 3;

const isOf = (known: Known, bar: Bar) => samePricesAndVolume(known.bar, bar);

/** One that can still change has no detail. */
const isClosed = (bars: readonly Bar[], i: number) => i < bars.length - 1 || bars[i]!.closed === true;

/** What the source of the page knows about the inside of the bars. Until it has answered, and if it fails, the estimate stays. */
export class Details {
  /** Another one with every answer. */
  version = 0;
  private source: VolumeSource | undefined;
  private data: Data | null = null;
  private readonly wanted = new Map<string, readonly Range[]>();
  private readonly known = new Map<number, Known>();
  private entries = 0;
  /** No bar before it has a detail, so most of a long history is not looked up. */
  private oldest = Infinity;
  private readonly running = new Set<{ readonly times: ReadonlySet<number>; end(): void }>();
  /** Until the chart rests. */
  private wait: (() => void) | null = null;
  /** Until something can be asked for again. */
  private again: (() => void) | null = null;
  private hasRefused = false;
  private isFailing = false;
  private readonly clock: Clock;
  private readonly around: { report(error: Error): void; changed(): void };

  constructor(clock: Clock, around: { report(error: Error): void; changed(): void }) {
    this.clock = clock;
    this.around = around;
  }

  get isOn(): boolean {
    return this.source !== undefined;
  }

  use(source: VolumeSource | undefined): void {
    if (source === this.source) {
      return;
    }
    this.source = source;
    this.isFailing = false;
    this.clear();
  }

  /** Nothing of before counts any more, as for another symbol. */
  clear(): void {
    this.wait?.();
    this.again?.();
    this.wait = this.again = null;
    this.hasRefused = false;
    for (const { end } of [...this.running]) {
      end();
    }
    this.wanted.clear();
    this.known.clear();
    this.entries = 0;
    this.oldest = Infinity;
    this.data = null;
    this.version++;
  }

  /** `key` shows these bars now. */
  want(key: string, data: Data, ranges: readonly Range[]): void {
    if (!this.source) {
      return;
    }
    const { symbol, interval } = this.data ?? data;
    // An answer is in the ticks of its symbol.
    if (symbol.id !== data.symbol.id || symbol.tickSize !== data.symbol.tickSize || interval !== data.interval) {
      this.clear();
    }
    this.data = data;
    const before = this.wanted.get(key);
    this.wanted.set(key, ranges);
    const isSame =
      before?.length === ranges.length &&
      before.every(({ from, to }, i) => from === ranges[i]!.from && to === ranges[i]!.to);
    // A chart that is dragged asks when it rests.
    if (!isSame) {
      this.wait?.();
    }
    if (!isSame || !this.wait) {
      this.askSoon();
    }
  }

  forget(key: string): void {
    this.wanted.delete(key);
  }

  of(bars: readonly Bar[], i: number): Spans | null {
    const bar = bars[i]!;
    if (bar.time < this.oldest) {
      return null;
    }
    const known = this.known.get(bar.time);
    return known && isOf(known, bar) && isClosed(bars, i) ? known.spans : null;
  }

  private askSoon(): void {
    this.wait = this.clock.after(STEADY, () => {
      this.wait = null;
      this.ask();
    });
  }

  private ask(): void {
    this.makeRoom(1);
    const missing = this.missing();
    while (missing.length && this.running.size < AT_ONCE && this.hasRoom(1)) {
      this.askFor(missing.splice(0, BATCH));
    }
  }

  /** The newest first. Wakes up when the next of the others can be asked for again. */
  private missing(): Bar[] {
    const { clock, known, running } = this;
    const now = clock.now();
    let next = Infinity;
    const missing = this.places().flatMap(([bars, i]) => {
      const bar = bars[i]!;
      if (!isClosed(bars, i) || [...running].some(({ times }) => times.has(bar.time))) {
        return [];
      }
      const before = known.get(bar.time);
      if (!before || !isOf(before, bar)) {
        return bar;
      }
      if (before.spans) {
        return [];
      }
      if (before.until <= now) {
        return bar;
      }
      next = Math.min(next, before.until);
      return [];
    });
    this.again?.();
    // A chart that is dragged then asks when it rests.
    this.again =
      next < Infinity
        ? clock.after(next - now, () => {
            if (!this.wait) {
              this.ask();
            }
          })
        : null;
    return missing;
  }

  /** Of the bars that are wanted, the newest first. Each study has its own limit, or one would take the room of the others. */
  private places(): (readonly [bars: readonly Bar[], i: number])[] {
    const bars = this.data?.bars ?? [];
    const places = new Set<number>();
    for (const ranges of this.wanted.values()) {
      let left = MOST_BARS;
      for (const { from, to } of [...ranges].reverse()) {
        for (let i = Math.min(to, bars.length - 1); i >= from && left; i--, left--) {
          places.add(i);
        }
        if (!left) {
          break;
        }
      }
    }
    return [...places].sort((a, b) => b - a).map((i) => [bars, i]);
  }

  private hasRoom(size: number): boolean {
    return this.entries + size <= MOST_ENTRIES;
  }

  /** For so many more entries those go that nobody wants. */
  private makeRoom(size: number): void {
    if (this.hasRoom(size)) {
      return;
    }
    const wanted = new Set(this.places().map(([bars, i]) => bars[i]!.time));
    for (const time of this.known.keys()) {
      if (!wanted.has(time)) {
        this.keep(time, null);
      }
    }
  }

  private keep(time: number, next: Known | null): void {
    this.entries -= sizeOf(this.known.get(time)?.spans);
    if (next) {
      this.known.set(time, next);
    } else {
      this.known.delete(time);
    }
    this.entries += sizeOf(next?.spans);
    if (next?.spans) {
      this.oldest = Math.min(this.oldest, time);
    }
  }

  private askFor(bars: readonly Bar[]): void {
    const { source, clock } = this;
    const { symbol, interval } = this.data!;
    const asked = new Map(bars.map((bar) => [bar.time, bar]));
    const controller = new AbortController();
    const one = {
      times: new Set(asked.keys()),
      end: () => {
        this.running.delete(one);
        cancelLimit();
        controller.abort();
      },
    };
    this.running.add(one);
    const settle = (read: ReadonlyMap<number, Spans | null>) => {
      if (!this.running.delete(one)) {
        return;
      }
      cancelLimit();
      // What is not in the answer can come later.
      const until = clock.now() + AGAIN;
      this.makeRoom([...read.values()].reduce((sum, spans) => sum + sizeOf(spans), 0));
      for (const [time, bar] of asked) {
        const spans = read.get(time) ?? null;
        // shortcut: what has no room stays an estimate on this symbol, let the oldest go once traders run into 100,000 entries.
        if (this.hasRoom(sizeOf(spans))) {
          this.keep(time, { bar, spans, until: read.has(time) ? Infinity : until });
        } else {
          this.keep(time, { bar, spans: null, until: Infinity });
        }
      }
      if (read.size) {
        this.version++;
        this.around.changed();
      }
      // Not at once: the next ones wait for the same rest.
      if (!this.wait) {
        this.askSoon();
      }
    };
    const fail = (cause: unknown) => {
      if (!this.running.has(one)) {
        return;
      }
      // Once, and not with every minute that a server is away.
      if (!this.isFailing) {
        this.around.report(because('"getVolume" of the source failed, so the volume profile stays an estimate', cause));
      }
      this.isFailing = true;
      settle(new Map());
    };
    const cancelLimit = clock.after(LIMIT, () => {
      fail(new Error(`no answer within ${LIMIT / 1000} seconds`));
      controller.abort();
    });
    // Not at once: a source can throw, and this can be inside of a frame.
    void Promise.resolve()
      .then(() =>
        source!.getVolume(
          { symbolId: symbol.id, interval, times: [...asked.keys()].sort((a, b) => a - b) },
          controller.signal,
        ),
      )
      .then((answer) => {
        if (!this.running.has(one)) {
          return;
        }
        const rejected: Error[] = [];
        const read = readAnswer(answer, asked, symbol.tickSize, (why) => void rejected.push(why));
        if (rejected.length && !this.hasRefused) {
          this.around.report(
            because(
              `${rejected.length} entries of "getVolume" cannot be right, so those bars stay estimated. The first one`,
              rejected[0],
            ),
          );
        }
        // Once for a symbol, and not with every minute in which it is asked for again.
        this.hasRefused ||= rejected.length > 0;
        this.isFailing = false;
        settle(read);
      })
      .catch(fail);
  }
}
