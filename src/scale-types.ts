import type { OURS } from './ours.ts';
import type { PriceLabels } from './types.ts';

/** What an axis writes that counts from a base. Nobody can write one: `@candlespan/chart-types/scales` has `percent`. */
export interface RelativeLabels {
  /** What `chart.state.priceLabels` says. */
  readonly name: Exclude<PriceLabels, 'price'>;
  readonly [OURS]: 'labels';
}

/** What the price axis of the main pane should be. Missing fields have their default. */
export interface ScaleSetting {
  /** Default: none, the scale is linear. `@candlespan/chart-types/scales` has it. */
  readonly logarithm?: Logarithm | undefined;
  /**
   * Default: prices. `percent` of `@candlespan/chart-types/scales` is the change since the close of the first visible bar, which the chart
   * names under the prices. Only what the axis writes is another one: ranges, frames, layers and `format` stay in prices.
   */
  readonly labels?: RelativeLabels | undefined;
  /**
   * A day, 'YYYY-MM-DD'. The percentages begin with the last close before it, and the chart loads back to that. Default: the
   * first visible bar.
   */
  readonly since?: string | undefined;
}

/** How prices are spread over the height. Asked only for values above 0. */
export interface Logarithm {
  /** Rises with the price. */
  to(price: number): number;
  /** The opposite. */
  from(place: number): number;
  /** Values to write on the axis, at least `spacing` pixels apart. `offset` is 100 for percent, where +10 stands at 110, else 0. */
  ticks(
    range: { readonly min: number; readonly max: number },
    height: number,
    step: number,
    spacing: number,
    offset: number,
  ): number[];
}
