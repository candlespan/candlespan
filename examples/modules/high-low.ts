import type { Bar, ChartModule } from '@candlespan/core';
import { legendRows } from '@candlespan/core/legend-rows';

export interface HighLowOptions {
  length?: number; // how many bars count, up to the last one. Default 20
}

/** Throws for a wrong option, before anything has changed. */
function lengthOf({ length = 20, ...others }: HighLowOptions): number {
  const [unknown] = Object.keys(others);
  if (unknown !== undefined) {
    throw new TypeError(`highLow: unknown option "${unknown}"`);
  }
  if (!Number.isInteger(length) || length < 1) {
    throw new RangeError(`highLow: "length" has to be a whole number from 1 on, not ${length}`);
  }
  return length;
}

/** Lines at the highest and the lowest price of the last bars, and both prices in the legend. */
export function highLow(
  options: HighLowOptions = {},
): ChartModule<'highLow', { update(options: HighLowOptions): void }> {
  const initial = lengthOf(options);
  return {
    name: 'highLow',
    attach({ main, redraw, text, watch }) {
      // Everything that changes is in here, because one module can be in several charts.
      let length = initial;
      let bars: readonly Bar[] = [];
      let complete = false;
      let found: { first: number; high: number; low: number } | null = null;
      let textColor: string;

      const search = () => {
        found = null;
        // There are older bars, and one of them can be higher than all that are loaded.
        if (bars.length < length && !complete) {
          return;
        }
        const first = Math.max(0, bars.length - length);
        let [high, low] = [-Infinity, Infinity];
        for (const bar of bars.slice(first)) {
          high = Math.max(high, bar.high);
          low = Math.min(low, bar.low);
        }
        found = { first, high, low };
      };

      watch(({ theme }) => {
        textColor = theme.text;
      });
      main.addLayer({
        // The chart reads this in every frame, and loads older bars until there are enough.
        get history() {
          return length;
        },
        update(data) {
          bars = data.bars;
          complete = data.complete;
          search();
        },
        range: (_from, to) => (found && to >= found.first ? { min: found.low, max: found.high } : null),
        draw(painter, { barWidth, theme, width, x, y }) {
          if (!found) {
            return;
          }
          const left = x(found.first) - barWidth / 2;
          for (const price of [found.high, found.low]) {
            painter.rect(left, y(price), width - left, 1, theme.crosshair);
          }
        },
        legend: legendRows(() => ({
          label: `${text('High/Low')} ${length}`,
          values: found ? [found.high, found.low].map((price) => ({ text: main.format(price), color: textColor })) : [],
        })),
      });

      const update = (changes: HighLowOptions) => {
        length = lengthOf({ length, ...changes }); // what is left out stays, `undefined` is the default
        search(); // `update` of the layer is only called when the bars are others
        redraw();
      };
      return { api: { update } };
    },
  };
}
