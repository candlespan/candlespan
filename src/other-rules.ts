import type { BarsRules } from './bars-rules.ts';
import type { FrameLayout } from './chart/frame-layout.ts';
import type { ReloadingLoader, SwitchingEvents } from './data/switching-loader.ts';
import type { Layer, OtherPrices, OtherSymbol } from './module-types.ts';
import type { ChosenScale, ScaleAbout } from './scale/scale-in-use.ts';
import type { Bar, ChartError, ChartOptions, Datafeed, Language } from './types.ts';

/** The module that has loaded a symbol. */
export interface SymbolOwner {
  readonly name: string;
  /** All it has now. */
  layers(): readonly Layer[];
}

/** The layers of each pane, the main one first. */
export type LayersByPane = readonly { readonly layers: readonly Layer[] }[];

/** The module of a layer. `guard` makes what it throws a failure of that module. */
export interface LayerOwner extends SymbolOwner {
  has(layer: Layer): boolean;
  guard<T>(run: () => T): T;
}

/** What the main symbol is asked from, and how the chart writes times. */
export interface Main extends Pick<ChartOptions, 'symbol' | 'interval' | 'datafeed' | 'timezone'> {
  readonly timeAxis: ScaleAbout['config']['timeAxis'];
  readonly lastPrice: false | { readonly label: boolean };
}

/** What other symbols need of their chart. */
export interface OthersChart {
  main(): Main;
  language(): Language;
  /** Of a tag whose price is not live. */
  readonly staleColor: string;
  createLoader(datafeed: Datafeed, events: SwitchingEvents): ReloadingLoader;
  /** Something of one of its symbols is different. */
  changed(owner: SymbolOwner): void;
  /** The prices fit again after a scale by hand. False while something is dragged: then nothing has happened. */
  fitPrices(): boolean;
  /** An error of one of its symbols, `error` if a datafeed or its loader gave one. */
  report(owner: SymbolOwner, message: string, error?: ChartError): void;
}

/** All other symbols of one chart: when they ask, and whom. */
export interface OtherSymbols {
  load(owner: SymbolOwner, symbol: string, datafeed?: Datafeed): OtherSymbol;
  /** The layer as the chart calls it, in the prices of its axis. `prices` is its `other`. It throws for one that is wrong. */
  layer(layer: Layer, prices: OtherPrices, owner: LayerOwner): Layer;
  /** What the main pane shows with these layers, once before each layout and when they change. The same object as long as nothing does. */
  scale(chosen: ChosenScale, panes: LayersByPane): ChosenScale;
  /** The main symbol is about to load: from here to `begin` nobody asks. For another interval all are empty at once. */
  wait(): void;
  /** The main symbol reloads from another datafeed, and so do those that follow it. */
  follow(): void;
  /** A load or reload of the main symbol has its bars, or has failed (`loaded` false). Those that wait ask now. */
  begin(loaded: boolean): void;
  /** All load again, one that waits as soon as it may. */
  reload(): void;
  /** Runs a frame, in which everything that they say stays the same. */
  during(frame: () => void): void;
  /** After a frame: they load the bars that are missing in this picture. */
  drawn(layout: FrameLayout, bars: readonly Bar[]): void;
  destroy(): void;
}

/** What `OtherSymbolRules` can do. It comes with the module that loads a symbol, and a chart without one does not have it. */
export interface OtherRules extends BarsRules {
  /** For a chart that cannot draw, and for a module that has left. It asks for nothing and says that it loads. */
  readonly none: OtherSymbol;
  /** Nobody asks before `begin`. */
  create(chart: OthersChart): OtherSymbols;
}
