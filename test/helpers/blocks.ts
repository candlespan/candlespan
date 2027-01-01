import { drawCandle } from '../../src/chart-types/candle.ts';
import type { ChartModule, ModuleChart } from '../../src/module-types.ts';
import { withRows, type PlainLayer } from './plain-layer.ts';

export interface BlocksOptions {
  id?: string;
  name?: string;
  derived?: boolean;
  range?: { min: number; max: number };
  layer?: Partial<PlainLayer>; // in place of its own functions
  like?: 'blocks' | 'candles';
}

/** A module named "types" with something in the place of the candles: the body of each bar in cyan, or the same candles. */
export function blocks({
  id = 'blocks',
  name = 'Blocks',
  derived,
  range,
  layer = {},
  like = 'blocks',
}: BlocksOptions = {}) {
  const seen = { chart: null as ModuleChart | null, updates: 0, draws: 0 };
  const own: PlainLayer = {
    update: () => void seen.updates++,
    range: () => range ?? null,
    draw(painter, frame) {
      seen.draws++;
      const { bars, from, to, bodyWidth, theme, x, y } = frame;
      for (let i = from; i <= to; i++) {
        const { open, close } = bars[i]!;
        if (like === 'candles') {
          drawCandle(painter, frame, i, bars[i]!, close >= open ? theme.up : theme.down);
        } else {
          const top = y(Math.max(open, close));
          painter.rect(x(i) - bodyWidth / 2, top, bodyWidth, Math.max(0.01, y(Math.min(open, close)) - top), '#00ffff');
        }
      }
    },
  };
  const module: ChartModule = {
    name: 'types',
    attach(chart) {
      seen.chart = chart;
      chart.setType({
        id,
        name,
        derived,
        layer: withRows(Object.defineProperties({ ...own }, Object.getOwnPropertyDescriptors(layer))),
      });
    },
  };
  return Object.assign(module, { seen });
}
