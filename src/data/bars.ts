import { intervalMs } from '../interval.ts';
import { samePricesAndVolume } from '../same-bar.ts';
import { countFirst } from '../time/count.ts';
import type { Bar, Interval } from '../types.ts';

// Bar arrays are ascending by time.

/** After so many live bars in a row that cannot be used, the shown price stands still. */
export const MAX_REJECTED = 3;

const MAX_TIME = 8.64e15; // the last instant a Date can hold

/** Returns null for a valid bar, otherwise the reason. */
export function checkBar(bar: Bar): string | null {
  if (typeof bar !== 'object' || bar === null) {
    return 'bar must be an object';
  }
  for (const field of ['time', 'open', 'high', 'low', 'close'] as const) {
    const value: unknown = bar[field];
    if (!Number.isFinite(value)) {
      return `${field} must be a finite number, got ${typeof value} ${String(value)}`;
    }
  }
  // Intl throws on such a time when a frame is drawn, so it must not get that far.
  if (Math.abs(bar.time) > MAX_TIME) {
    return `time ${bar.time} is outside the Date range, check the unit: it must be Unix milliseconds`;
  }
  // Read into the wrong fields, for example. It would be drawn upside down.
  if (bar.high < bar.low) {
    return `high ${bar.high} is below low ${bar.low}`;
  }
  const closed: unknown = bar.closed;
  if (closed === undefined || typeof closed === 'boolean') {
    return null;
  }
  return `closed must be true or false, got ${typeof closed} ${String(closed)}`;
}

export function checkBars(bars: readonly Bar[]): string | null {
  if (!Array.isArray(bars)) {
    return 'bars must be an array';
  }
  for (let i = 0; i < bars.length; i++) {
    const reason = checkBar(bars[i]!);
    if (reason) {
      return `bar ${i}: ${reason}`;
    }
    if (i > 0 && bars[i]!.time <= bars[i - 1]!.time) {
      return `bar ${i}: times must be strictly ascending`;
    }
  }
  return null;
}

/** Seconds since 2001 are milliseconds of the first days of 1970. There the bars are 1000 times too close together. */
export function checkUnit(bars: readonly Bar[], interval: Interval): string | null {
  const [first, last] = [bars[0], bars.at(-1)];
  if (!first || !last || last.time < 1e9 || last.time > 1e11) {
    return null;
  }
  if (last.time - first.time >= ((bars.length - 1) * intervalMs(interval)) / 100) {
    return null;
  }
  return `time ${last.time} looks like Unix seconds, and it must be Unix milliseconds`;
}

export function copyBar({ time, open, high, low, close, volume, closed }: Bar): Bar {
  const bar: Bar = { time, open, high, low, close };
  if (Number.isFinite(volume)) {
    bar.volume = volume; // optional, so a bad one costs no bar
  }
  if (closed) {
    bar.closed = true;
  }
  return bar;
}

/**
 * `bar` where `before` stood. Closed stays closed while prices and volume do, for example when history repeats the bar
 * without the field. Frozen, as every bar that the loader has.
 */
export function inPlaceOf(before: Bar | undefined, bar: Bar): Bar {
  return before && !bar.closed && onlyCloses(bar, before) ? Object.freeze({ ...bar, closed: true }) : bar;
}

/** Whether `bar` says nothing else than that `before` is closed. */
export function onlyCloses(before: Bar, bar: Bar): boolean {
  return bar.closed === true && samePricesAndVolume(before, bar);
}

/**
 * Whether `bar` is provably a later state than `other`, of the same time: while a bar is open, its range and its volume
 * only grow, and closed is the end. When one of these says the opposite, or when none says anything, it is not.
 */
export function isLaterState(bar: Bar, other: Bar): boolean {
  const isAhead = (a: Bar, b: Bar) =>
    (a.closed === true && !b.closed) || a.high > b.high || a.low < b.low || a.volume! > b.volume!; // false without one
  return isAhead(bar, other) && !isAhead(other, bar);
}

/** The page wins on equal time. */
export function mergeBars(base: readonly Bar[], page: readonly Bar[]): Bar[] {
  const byTime = new Map(base.map((bar) => [bar.time, bar]));
  for (const bar of page) {
    byTime.set(bar.time, inPlaceOf(byTime.get(bar.time), bar));
  }
  return [...byTime.values()].sort((a, b) => a.time - b.time);
}

/** The last bar that opens at or before `time`. */
export function barUpTo(bars: readonly Bar[], time: number): Bar | undefined {
  let i = bars.length - 1;
  while (i >= 0 && bars[i]!.time > time) {
    i--;
  }
  return bars[i];
}

/** How many bars are newer. All of them without a time. */
export const countAfter = (bars: readonly Bar[], time = -Infinity): number =>
  bars.length - countFirst(bars.length, (i) => bars[i]!.time <= time);

export function sameBar(a: Bar, b: Bar): boolean {
  return a.time === b.time && a.open === b.open && a.high === b.high && a.low === b.low && a.close === b.close;
}

export function sameBarAndVolume(a: Bar, b: Bar): boolean {
  return samePricesAndVolume(a, b) && !a.closed === !b.closed;
}

/** Tells whether the last bar received with the same time was the same one. Remembers the last 100. */
export function repeatCheck(same = sameBar): (bar: Bar) => boolean {
  const seen = new Map<number, Bar>();
  return (bar) => {
    const before = seen.get(bar.time);
    seen.delete(bar.time); // so that it counts as new
    seen.set(bar.time, bar);
    if (seen.size > 100) {
      seen.delete(seen.keys().next().value!);
    }
    return before !== undefined && same(before, bar);
  };
}

/**
 * Tells whether live bars were missed in silence, for example while a laptop slept: a bar is more than one interval
 * newer than the last one, and since that one there was a pause of more than 30 seconds without any.
 * A jump alone is no sign, because a quiet market has intervals without a trade. After more than 5 minutes the very
 * next bar counts too: the end of the last one may be missing, for example after a night on a daily chart.
 */
export function jumpCheck(interval: number): (bar: Bar, last: Bar | undefined) => boolean {
  let heardAt = Date.now();
  let pause = 0;
  return (bar, last) => {
    const now = Date.now();
    pause = Math.max(pause, now - heardAt);
    heardAt = now;
    if (last && bar.time <= last.time) {
      return false;
    }
    const jumped = last !== undefined && pause > (bar.time - last.time > interval ? 30_000 : 300_000);
    pause = 0;
    return jumped;
  };
}

/** Puts a bar at its place, over one with the same time. Mutates bars. Returns how many there are more now. */
export function placeBar(bars: Bar[], bar: Bar): 0 | 1 {
  let i = bars.length;
  while (i > 0 && bars[i - 1]!.time >= bar.time) {
    i--;
  }
  const isNew = bars[i]?.time !== bar.time;
  bars.splice(i, isNew ? 0 : 1, inPlaceOf(bars[i], bar));
  return isNew ? 1 : 0;
}

/** Mutates bars. */
export function applyLiveBar(bars: Bar[], bar: Bar): 'replaced' | 'appended' | 'dropped' {
  const last = bars.at(-1);
  if (last && bar.time < last.time) {
    return 'dropped';
  }
  if (last && bar.time === last.time) {
    bars[bars.length - 1] = inPlaceOf(last, bar);
    return 'replaced';
  }
  bars.push(bar);
  return 'appended';
}
