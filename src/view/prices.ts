import type { InsideChart } from '../inside-rules.ts';
import { withChanges } from '../known-options.ts';

/** What the price axis shows from its lower end to its upper one. */
export interface ShownPrices {
  readonly low: number;
  readonly high: number;
  /** The range fits the bars in the plot. False: a trader or the page has fixed it. */
  readonly isAuto: boolean;
}

/** A fixed range, or whether it fits the bars. `isAuto: true` counts before a range, and `false` without one keeps what is there now. */
export type WantedPrices =
  | { readonly low: number; readonly high: number; readonly isAuto?: boolean | undefined }
  | { readonly isAuto: boolean; readonly low?: undefined; readonly high?: undefined };

export function pricesOf(
  drawn: InsideChart['picture']['drawn'],
  { manualRange }: InsideChart['viewState'],
): ShownPrices | null {
  const range = drawn?.frames.length ? drawn.layout.panes[0]!.axis?.range : undefined;
  return range ? Object.freeze({ low: range.min, high: range.max, isAuto: !manualRange }) : null;
}

export const areSamePrices = (one: ShownPrices, other: ShownPrices) =>
  one.low === other.low && one.high === other.high && one.isAuto === other.isAuto;

export function setPrices(chart: InsideChart | undefined, wanted: WantedPrices): void {
  const { low, high, isAuto = false } = withChanges<ShownPrices>('view.prices', ['low', 'high', 'isAuto'], {}, wanted);
  if (typeof isAuto !== 'boolean') {
    throw new TypeError(`view.prices: "isAuto" must be a boolean, got ${typeof isAuto}`);
  }
  const isRange = low !== undefined || high !== undefined;
  // Closer ones than that cannot be told apart in a picture.
  if (
    isRange &&
    !(
      Number.isFinite(low) &&
      Number.isFinite(high) &&
      high! - low! > Math.max(Math.abs(low!), Math.abs(high!)) * 1e-12 &&
      high! - low! < Infinity
    )
  ) {
    throw new RangeError(`view.prices: "low" must be below "high", got ${String(low)} and ${String(high)}`);
  }
  if (!isRange && wanted.isAuto === undefined) {
    throw new TypeError('view.prices: needs "low" and "high", or "isAuto"');
  }
  if (!chart) {
    return;
  }
  const { viewState, picture } = chart;
  if (isAuto) {
    viewState.fitPrices();
  } else if (isRange) {
    viewState.manualRange = { min: low!, max: high! };
  } else {
    viewState.manualRange ??= picture.drawn?.layout.panes[0]?.axis?.range ?? null;
  }
  picture.invalidate();
}
