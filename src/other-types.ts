import type { OURS } from './ours.ts';
import type { Bar, ChartState, Datafeed, SymbolInfo } from './types.ts';

/**
 * Another symbol, in the interval of the chart. After every change `Layer.update` is called for the layers of the module
 * that has loaded it. Its functions work without the object.
 */
export interface OtherSymbol {
  /** Null until it is known. */
  readonly info: Readonly<SymbolInfo> | null;
  /** Frozen, and the same list during a frame. Empty while it loads after a change of the interval. */
  readonly bars: readonly Bar[];
  readonly status: ChartState['status'];
  readonly message: string | null;
  readonly live: boolean;
  /** Bars that the view needs are on their way, or have failed and are asked for again. Null: nothing is missing. */
  readonly missing: 'loading' | 'failed' | null;
  /** One of its prices as a text, by its own tick size and in the language of the chart. */
  format(price: number): string;
  /** Loads again behind the old bars, marked as not live meanwhile. After a failure it starts over. Default: the datafeed that it
   * has, and that of the chart for one that has failed because the chart went to another one. */
  reload(datafeed?: Datafeed): void;
  /** Ends its subscription. The end of the module does it too. */
  remove(): void;
}

/** For a layer that shows another symbol. */
export interface OtherPrices {
  /** From `loadSymbol` of the same module. It is read once, when the layer is added. */
  readonly symbol: OtherSymbol;
  /** Its real price at a bar of the chart, null where it has none. */
  price(index: number): number | null;
  /** Of its percentage in the legend, and of its tag on the axis. Read in every frame. Without it there is no tag. */
  readonly color?: string | undefined;
}

/** What loads other symbols. Nobody can write it: `@candlespan/core/other-symbols` has `otherSymbols`. */
export interface OtherSymbolRules {
  readonly [OURS]: 'other-symbols';
}
