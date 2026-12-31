import type { InsideChart } from '../inside-rules.ts';
import { samePricesAndVolume } from '../same-bar.ts';
import type { Bar, ChartState } from '../types.ts';

/** The bars that the chart has loaded, as they stand in its last frame. */
export interface LoadedBars {
  readonly symbol: string;
  readonly interval: ChartState['interval'];
  /** From the oldest to the newest, frozen. */
  readonly bars: readonly Readonly<Bar>[];
  /** There are no older ones. False: the chart asks for them once it needs them. */
  readonly complete: boolean;
}

export function barsOf(
  drawn: InsideChart['picture']['drawn'],
  { complete }: InsideChart['loader'],
  { symbol, interval }: ChartState,
): LoadedBars | null {
  const bars = drawn?.frames[0]?.bars;
  return bars ? Object.freeze({ symbol, interval, bars, complete }) : null;
}

const isSameSeries = (one: LoadedBars, other: LoadedBars) =>
  one.symbol === other.symbol && one.interval === other.interval;

/** Which is the first bar that differs from before. Their number, if there is none. */
export function changedFrom(now: LoadedBars | null, before: LoadedBars | null): number {
  if (!now || !before || !isSameSeries(now, before)) {
    return 0;
  }
  const [bars, old] = [now.bars, before.bars];
  let from = 0;
  // From the start, or a price that was corrected in the middle would be missed. 100,000 bars that are the same take a tenth of a millisecond.
  while (
    from < bars.length &&
    samePricesAndVolume(bars[from]!, old[from]) &&
    bars[from]!.closed === old[from]!.closed
  ) {
    from++;
  }
  return from;
}

export const areSameBars = (one: LoadedBars, other: LoadedBars): boolean =>
  isSameSeries(one, other) &&
  one.complete === other.complete &&
  (one.bars === other.bars || (one.bars.length === other.bars.length && changedFrom(one, other) === one.bars.length));
