import { legendRows } from '../../src/legend-rows.ts';
import type { Layer, LegendRow } from '../../src/module-types.ts';

/** A layer as most tests write it: with a plain function for its row. */
export interface PlainLayer extends Omit<Layer, 'legend'> {
  legend?(index: number): LegendRow | null;
}

/** The layer with a row that the chart can draw. */
export function withRows(layer: PlainLayer): Layer {
  const { legend } = layer;
  return Object.create(layer, {
    legend: { value: legend && legendRows((index) => legend.call(layer, index)) },
  }) as Layer;
}
