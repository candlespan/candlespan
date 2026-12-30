import { legendRows } from '../legend-rows.ts';
import type { Layer, LegendRow, OtherPrices, OtherSymbol } from '../module-types.ts';
import { pricesAt } from '../other-symbols.ts';
import { drawnY } from '../scale/drawn-y.ts';
import { nearLine } from '../scale/near-line.ts';

const WIDTH = 2;

/** Asked in every frame. */
export interface LineLook {
  /** As it can be seen on the background. */
  readonly color: string;
  /** Null: the row is there only while something is wrong or missing. */
  readonly row: Pick<LegendRow, 'actions'> | null;
}

/** Another symbol as a line. The chart writes what its row says besides the buttons, and its tag. */
export function symbolLine(symbol: OtherSymbol, look: () => LineLook): Layer {
  let priceAt: OtherPrices['price'] = () => null;
  return {
    other: {
      symbol,
      price: (index) => priceAt(index),
      get color() {
        return look().color;
      },
    },
    update({ bars, interval, symbol: { timezone } }) {
      priceAt = pricesAt(bars, symbol.bars, { interval, timezone });
    },
    draw(painter, frame) {
      const { bars, from, to, x } = frame;
      const points: number[] = [];
      // One bar more at both ends: the line goes on to the edge of the pane.
      for (let i = Math.max(0, from - 1); i <= Math.min(bars.length - 1, to + 1); i++) {
        const price = priceAt(i);
        points.push(x(i), price === null ? NaN : drawnY(frame, price)); // NaN is a gap
      }
      painter.line(points, WIDTH, look().color);
    },
    hit(at, frame) {
      const distance = nearLine(frame, at, (bar) => {
        const price = priceAt(bar);
        return price === null ? NaN : drawnY(frame, price);
      });
      return distance <= at.reach ? { distance, items: 'row' } : null;
    },
    legend: legendRows(() => {
      const { row } = look();
      return row && { ...row, label: '', values: [] };
    }),
  };
}

/** Only the row, for one that is hidden or that this page cannot load. */
export const onlyRow = (row: () => LegendRow | null): Layer => ({ draw() {}, legend: legendRows(row) });
