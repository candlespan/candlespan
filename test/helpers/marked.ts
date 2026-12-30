import type { ChartModule } from '../../src/module-types.ts';

export interface MarkedOptions {
  text?: string;
  own?: boolean; // in a pane of its own, in the middle
  color?: string;
}

/** A module that draws a label at a value of the axis, and nothing else. */
export function marked(
  value: number,
  { text = value.toFixed(2), own, color = '#ff00ff' }: MarkedOptions = {},
): ChartModule {
  return {
    name: 'test',
    attach({ main, addPane }) {
      const pane = own ? addPane({ range: { min: value - 1, max: value + 1 } }) : main;
      pane.addLayer({ draw: (painter) => painter.axisLabel(value, text, color) });
    },
  };
}
