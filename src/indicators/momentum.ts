import type { Bar } from '../types.ts';
import { simpleAverage } from './averages.ts';
import { defineLive } from './define-live.ts';
import { BLUE, colorOf, lengthOf, MOMENTUM, ORANGE, PINK, TEAL, widthOf } from './parts.ts';
import { beginningAt, mean, windowed } from './stages.ts';
import { highest, lowest } from './windows.ts';

/** Where the close is between the lowest and the highest price of the last bars, 0 to 100. */
function placeInRange(bars: readonly Bar[], length: number): number[] {
  const top = highest(
    bars.map((bar) => bar.high),
    length,
  );
  const bottom = lowest(
    bars.map((bar) => bar.low),
    length,
  );
  return bars.map(({ close }, i) => {
    const range = top[i]! - bottom[i]!;
    // Without any move it is neither high nor low, as in the RSI.
    return range === 0 ? 50 : (100 * (close - bottom[i]!)) / range;
  });
}

/** Lane's stochastic oscillator: where the close is between the lowest and the highest price of the last bars. */
export const stochastic = /* @__PURE__ */ defineLive({
  id: 'stochastic',
  name: 'Stochastic',
  description: 'Stochastic oscillator',
  keywords: ['STOCH', 'Lane'],
  group: MOMENTUM,
  inputs: {
    length: lengthOf('Length', 14),
    smoothing: lengthOf('%K smoothing', 3),
    signal: lengthOf('%D length', 3),
    kColor: colorOf('%K color', BLUE),
    kWidth: widthOf('%K line width'),
    dColor: colorOf('%D color', ORANGE),
    dWidth: widthOf('%D line width'),
  },
  warmup: ({ length, smoothing, signal }) => length + smoothing + signal - 3,
  pane: 'own',
  range: { min: 0, max: 100 },
  levels: [20, 80],
  decimals: 1,
  plots: {
    k: { type: 'line', color: 'kColor', width: 'kWidth' },
    d: { type: 'line', color: 'dColor', width: 'dWidth' },
  },
  calculate(bars, { length, smoothing, signal }, _, memory) {
    const places = windowed(memory, bars, length - 1, (all) => placeInRange(all, length));
    const k = beginningAt(memory, length - 1, places, (known) => mean(memory, known, smoothing));
    return { k, d: beginningAt(memory, length + smoothing - 2, k, (known) => mean(memory, known, signal)) };
  },
});

/** What Lambert took so that most values lie between -100 and 100. */
const LAMBERT = 0.015;

/** Lambert's commodity channel index: how far the typical price is from its mean, in average distances. */
export const cci = /* @__PURE__ */ defineLive(
  {
    id: 'cci',
    name: 'CCI',
    description: 'Commodity channel index',
    keywords: ['Lambert'],
    group: MOMENTUM,
    inputs: { length: lengthOf('Length', 20), color: colorOf('Color', TEAL), width: widthOf('Line width') },
    warmup: ({ length }) => length - 1,
    pane: 'own',
    levels: [-100, 100],
    decimals: 1,
    plots: { value: { type: 'line', color: 'color', width: 'width' } },
    calculate(bars, { length }) {
      const prices = bars.map(({ high, low, close }) => (high + low + close) / 3);
      const [top, bottom] = [highest(prices, length), lowest(prices, length)];
      return {
        value: simpleAverage(prices, length).map((mean, i) => {
          // Or it would divide one rounding error by another.
          if (Number.isNaN(mean) || top[i] === bottom[i]) {
            return top[i]! - bottom[i]!;
          }
          let sum = 0;
          for (let each = i - length + 1; each <= i; each++) {
            sum += Math.abs(prices[each]! - mean);
          }
          return (prices[i]! - mean) / ((LAMBERT * sum) / length);
        }),
      };
    },
  },
  ({ length }) => ({ before: length - 1, block: length }),
);

/** Williams' %R: how far the close is below the highest price of the last bars, from 0 down to -100. */
export const williamsR = /* @__PURE__ */ defineLive(
  {
    id: 'williams-r',
    name: 'Williams %R',
    description: 'Williams percent range',
    keywords: ['WPR', 'Larry Williams'],
    group: MOMENTUM,
    inputs: { length: lengthOf('Length', 14), color: colorOf('Color', PINK), width: widthOf('Line width') },
    warmup: ({ length }) => length - 1,
    pane: 'own',
    range: { min: -100, max: 0 },
    levels: [-80, -20],
    decimals: 1,
    plots: { value: { type: 'line', color: 'color', width: 'width' } },
    calculate: (bars, { length }) => ({ value: placeInRange(bars, length).map((place) => place - 100) }),
  },
  ({ length }) => ({ before: length - 1 }),
);
