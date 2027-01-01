import type { InsideChart } from '../inside-rules.ts';
import { withChanges } from '../known-options.ts';
import { visibleRange, xOfIndex } from '../scale/view.ts';
import { barTimeOf, checkTime, type DayOrTime, type TimeTravel } from '../time-travel.ts';

/** The bars between the edges of the plot. */
export interface ShownTimes {
  /** Time of the first bar, in Unix milliseconds. */
  readonly from: number;
  /** Time of the last one. */
  readonly to: number;
  /** Places that are empty after the newest bar. 0 while it is out of the plot. */
  readonly rightBars: number;
}

/** The times that the plot is to show from edge to edge. */
export interface WantedTimes {
  /** A day like '2026-03-12', as the exchange counts it, or a time in Unix milliseconds. */
  readonly from: string | number;
  /** The same. A day counts to its end. Default: the newest bar. */
  readonly to?: string | number | undefined;
  /** Empty places after the newest bar, if it is among them. Default: none with `to`, and without it as many as `view.rightBars` of the chart. */
  readonly rightBars?: number | undefined;
}

/** So much of a bar in the plot, in CSS pixels, is an error of rounding. */
const SPECK = 0.5;

export function timesOf(drawn: InsideChart['picture']['drawn']): ShownTimes | null {
  const frame = drawn?.frames[0];
  if (!frame) {
    return null;
  }
  const { bars, width, barWidth } = frame;
  const { view } = drawn!.layout;
  let { from, to } = visibleRange(view, width, bars.length)!;
  const x = (index: number) => xOfIndex(view, width, bars.length, index);
  if (from < to && x(from) + barWidth / 2 < SPECK) {
    from++;
  }
  if (from < to && width - x(to) + barWidth / 2 < SPECK) {
    to--;
  }
  return Object.freeze({
    from: bars[from]!.time,
    to: bars[to]!.time,
    rightBars: Math.max(0, Math.round(view.rightOffset * 100) / 100),
  });
}

export const areSameTimes = (one: ShownTimes, other: ShownTimes) =>
  one.from === other.from && one.to === other.to && one.rightBars === other.rightBars;

export function showTimes(travel: TimeTravel, wanted: WantedTimes): Promise<boolean> {
  const { from, to, rightBars } = withChanges<WantedTimes>('view.times', ['from', 'to', 'rightBars'], {}, wanted);
  checkTime('view.times: "from"', from as DayOrTime);
  if (to !== undefined) {
    checkTime('view.times: "to"', to);
  }
  // A day is neither before nor after a time here, as `'2026-03-12' > 5` is false: only the symbol tells when it begins.
  if (from! > to!) {
    throw new RangeError(`view.times: "from" must not be after "to", got ${from} and ${to}`);
  }
  if (rightBars !== undefined && !(Number.isFinite(rightBars) && rightBars >= 0)) {
    throw new RangeError(`view.times: "rightBars" must be 0 or more, got ${String(rightBars)}`);
  }
  return travel.go(from!, (state) => ({
    to: to === undefined ? undefined : barTimeOf(to, state, true),
    fills: true,
    rightBars,
  }));
}
