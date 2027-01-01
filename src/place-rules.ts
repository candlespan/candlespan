import type { ChartConfig } from './chart/config.ts';
import type { FrameLayout } from './chart/frame-layout.ts';
import type { ViewState } from './chart/view-state.ts';
import type { ModuleChart, PlaceRules } from './module-types.ts';
import type { Bar, Interval } from './types.ts';

export type { FrameLayout } from './chart/frame-layout.ts';
export type ShownPlace = Parameters<ModuleChart['show']>[1];

/** What a frame has drawn. */
export interface DrawnData {
  readonly bars: readonly Bar[];
  readonly interval: Interval;
  readonly complete: boolean;
  readonly tickSize: number;
  /** Its weeks begin on Sunday. */
  readonly fromSunday?: boolean;
  /** When the places after the last bar begin, if a layer knows. */
  readonly future: ((index: number) => number) | null;
}

/** What going to a place needs of its chart. */
export interface PlacesChart {
  readonly viewState: ViewState;
  limits(): ChartConfig['view'];
  /** The share of the pane that stays free above and below the prices. Null: a trader could not put the prices back. */
  margin(): number | null;
  redraw(): void;
}

/** What brings a chart to a place. */
export interface Places {
  /** It ends when the module that asks has left. */
  ask(place: ShownPlace, module: { readonly left: boolean }): Promise<boolean>;
  /** At the end of a frame with bars. True: it needs older ones. */
  settle(layout: FrameLayout, data: DrawnData): boolean;
  /** Whoever waits gets this answer, false without one. */
  end(isShown?: boolean): void;
}

/** What `@candlespan/core/places` really has. */
export interface OwnPlaceRules extends PlaceRules {
  create(chart: PlacesChart): Places;
}
