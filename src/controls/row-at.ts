import type { Layer, LegendRow } from '../module-types.ts';

/** Finds rows of the legends of one chart. Their actions can be run with any button: they know the one they stand behind. */
export interface RowFinder {
  /** The one that can be seen there. */
  at(point: { readonly clientX: number; readonly clientY: number }): LegendRow | null;
  of(layer: Layer): LegendRow | null;
}

/** By the root of the chart. Empty while a chart shows no row. */
export const rowFinders = /* @__PURE__ */ new WeakMap<HTMLElement, RowFinder>();
