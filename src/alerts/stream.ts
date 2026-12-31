import type { Clock } from '../clock.ts';
import { BUILT_FROM, type BuildingDatafeed } from '../data/built-from.ts';
import { inTime } from '../data/time-limit.ts';
import { intervalMs } from '../interval.ts';
import type { PageLife } from '../page-life.ts';
import { because, isObject } from '../tell-page.ts';
import type { Bar, Datafeed, Interval, SymbolInfo } from '../types.ts';
import { isSamePrice } from './crossing.ts';
import { isNumber } from './read.ts';
import { LIMIT, POLL } from './source.ts';
import type { Alert, Fired } from './types.ts';

/** The last price that was seen, and the bar that it came with. */
export type Seen = Pick<Bar, 'time' | 'close'>;

export interface StreamParts {
  readonly datafeed: Datafeed;
  /** As the chart has asked for it. */
  readonly symbol: string;
  readonly id: string;
  readonly tickSize: number;
  readonly interval: Interval;
  readonly clock: Clock;
  /** Unix milliseconds. Goes on while the device sleeps. */
  wall(): number;
  readonly page: Pick<PageLife, 'hidden' | 'watch'>;
  /** What the live chart shows now, so that the first price of a quiet market is compared with something. */
  readonly first: Seen | null;
  /** Those that the price has crossed between these two. */
  crossed(before: number, now: number): readonly Alert[];
  fire(alerts: readonly Alert[], fired: Fired): void;
  /** `isWaiting` is another one. */
  changed(): void;
  report(error: unknown): void;
}

export interface Stream {
  /** No price was seen yet, or none since the last break. */
  readonly isWaiting: boolean;
  /** The datafeed gives no prices. It is asked again. */
  readonly isFailing: boolean;
  end(): void;
}

/** Milliseconds without a timer or a price, and the page has slept. A browser runs the timers of a hidden one once a minute. */
const ASLEEP = 5000;
const ASLEEP_HIDDEN = 90_000;
const LOOK = 1000;
/** Bars that are asked for to see whether some are missing. */
const PAGE = 10;

const isBar = (bar: unknown): bar is Bar => {
  const { time, open, high, low, close } = (isObject(bar) ? bar : {}) as Bar;
  return [time, open, high, low, close].every(isNumber) && close <= high && close >= low;
};

/**
 * Every live price of one symbol, also those between two frames and those of a page in the background. Prices are compared only
 * with the one before, and a break ends that: no connection, sleep, or bars that never came.
 */
export function streamOf(parts: StreamParts): Stream {
  const { datafeed, symbol, id, tickSize, interval, clock, wall, page, crossed, fire, changed, report } = parts;
  const controller = new AbortController();
  const { signal } = controller;
  let last = parts.first;
  let sent = interval; // of the bars that come
  /** What has come, and when, before it is known to which bar `last` belongs. */
  let early: { readonly bar: Bar; readonly at: number }[] | null = null;
  let cancel = () => {};
  let cancelRetry = () => {};
  let stop = () => {};
  let isTold = false;
  let lookedAt = wall();
  let wasHidden = page.hidden;

  const set = (next: Seen | null) => {
    const isOther = !last !== !next;
    last = next;
    if (isOther && !signal.aborted) {
      changed();
    }
  };
  /** The page runs just now. */
  const look = () => {
    const [now, isHidden] = [wall(), page.hidden];
    if (now - lookedAt > (wasHidden || isHidden ? ASLEEP_HIDDEN : ASLEEP)) {
      set(null);
    }
    lookedAt = now;
    wasHidden = isHidden;
  };
  const tick = () => {
    cancel = clock.after(LOOK, tick);
    look();
  };

  const newestBars = () =>
    inTime(
      LIMIT,
      async (own) => datafeed.getBars({ symbol: await info, interval: sent, limit: PAGE }, own),
      signal,
      clock,
    );
  /** Whether nothing has traded between these two bars but what was seen. A page that cannot be had proves nothing against it. */
  const isWhole = async (before: Seen, next: number): Promise<boolean> => {
    let bars: readonly Bar[];
    try {
      bars = await newestBars();
    } catch {
      return true;
    }
    const isSame = (price: number) => isSamePrice(price, before.close, tickSize);
    const isFlat = ({ open, high, low, close }: Bar) => [open, high, low, close].every(isSame);
    if (bars.length >= PAGE && bars[0]!.time > before.time) {
      return false;
    }
    return bars.every((bar) =>
      bar.time === before.time ? isSame(bar.close) : bar.time < before.time || bar.time >= next || isFlat(bar),
    );
  };

  const onBar = (bar: Bar, at = wall()) => {
    look();
    if (!isBar(bar)) {
      return set(null);
    }
    const before = last;
    if (before && bar.time < before.time) {
      return;
    }
    const { time, close } = bar;
    set({ time, close });
    if (!before) {
      return;
    }
    const hit = crossed(before.close, close);
    if (!hit.length) {
      return;
    }
    const fired = Object.freeze({ time: Math.round(at), price: close });
    if (time - before.time <= intervalMs(sent)) {
      return fire(hit, fired);
    }
    void isWhole(before, time).then((isRight) => {
      if (isRight && !signal.aborted) {
        fire(hit, fired);
      }
    });
  };

  let info!: Promise<SymbolInfo>;
  const start = async () => {
    let isOver = false;
    const fail = (cause: unknown) => {
      if (isOver || signal.aborted) {
        return;
      }
      isOver = true;
      set(null);
      if (!isTold) {
        report(because('The alerts get no prices', cause));
      }
      isTold = true;
      changed();
      cancelRetry = clock.after(POLL, () => void start());
    };
    try {
      // The object of the datafeed itself: some know their symbols by it, and that of the chart is a copy.
      info = inTime(LIMIT, (own) => datafeed.resolveSymbol(symbol, own), signal, clock);
      const found = await info;
      if (isOver || signal.aborted) {
        return;
      }
      if (found.id !== id) {
        throw new Error(`"${symbol}" is another symbol now`);
      }
      sent = (datafeed as BuildingDatafeed)[BUILT_FROM]?.({ symbol: found, interval }) ?? interval;
      // The chart has shown its price in a bar that is built from those that come. It belongs to the newest one of them.
      const newest = last && sent !== interval ? newestBars().catch(() => []) : null;
      early = newest && [];
      const end = datafeed.subscribeBars(
        { symbol: found, interval: sent },
        {
          onBar: (bar) =>
            void (signal.aborted || isOver || (early ? early.push({ bar: { ...bar }, at: wall() }) : onBar(bar))),
          onDisconnect() {
            if (signal.aborted || isOver) {
              return;
            }
            early &&= [];
            set(null);
          },
          onReconnect() {},
        },
      );
      if (typeof end !== 'function') {
        throw new TypeError('subscribeBars has to return a function that ends the subscription');
      }
      stop = () => {
        try {
          end();
        } catch (cause) {
          report(because('The end of subscribeBars threw', cause));
        }
      };
      if (isTold) {
        isTold = false;
        changed();
      }
      if (signal.aborted) {
        return stop();
      }
      if (!newest) {
        return;
      }
      const time = (await newest).at(-1)?.time;
      if (signal.aborted) {
        return;
      }
      set(last && time !== undefined ? { ...last, time } : null);
      const waiting = early!;
      early = null;
      for (const { bar, at } of waiting) {
        onBar(bar, at);
      }
    } catch (cause) {
      fail(cause);
    }
  };

  cancel = clock.after(LOOK, tick);
  const leave = page.watch(look);
  // Not at once: a datafeed can throw, and whoever has asked for this does not have it yet.
  cancelRetry = clock.after(0, () => void start());
  return {
    get isWaiting() {
      return !last;
    },
    get isFailing() {
      return isTold;
    },
    end() {
      if (signal.aborted) {
        return;
      }
      controller.abort();
      cancel();
      cancelRetry();
      leave();
      stop();
    },
  };
}
