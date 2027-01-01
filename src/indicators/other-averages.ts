import type { PriceName } from '../controls/inputs.ts';
import type { Bar } from '../types.ts';
import { simpleAverage } from './averages.ts';
import { defineLive } from './define-live.ts';
import { AVERAGES, BLUE, closesOf, colorOf, lengthOf, ORANGE, PINK, PURPLE, ratio, text, widthOf } from './parts.ts';
import { beginningAt, mean, moves } from './stages.ts';
import { volumesOf } from './traded.ts';

/** The mean of the last closes, each as often as its volume says. */
export const vwma = /* @__PURE__ */ defineLive(
  {
    id: 'vwma',
    name: 'VWMA',
    description: 'Volume weighted moving average',
    keywords: ['volume MA'],
    group: AVERAGES,
    inputs: { length: lengthOf('Length', 20), color: colorOf('Color', PINK), width: widthOf('Line width') },
    warmup: ({ length }) => length - 1,
    pane: 'main',
    plots: { value: { type: 'line', color: 'color', width: 'width' } },
    calculate(bars, { length }, _, memory) {
      const volumes = volumesOf(memory, 'VWMA', bars);
      const amounts = simpleAverage(volumes, length);
      // Where nothing was traded there is no price.
      return {
        value: simpleAverage(
          bars.map(({ close }, i) => close * volumes[i]!),
          length,
        ).map((money, i) => ratio(money, amounts[i]!, NaN)),
      };
    },
  },
  ({ length }) => ({ before: length - 1, block: length }),
);

/** So much of the start may be left: it is a close, some percent away from the average that the older bars would give. */
const UNKNOWN_SHARE = 0.001;

/** Kaufman's average: fast while the price goes one way, slow while it goes to and fro. */
export const kama = /* @__PURE__ */ defineLive({
  id: 'kama',
  name: 'KAMA',
  description: "Kaufman's adaptive moving average",
  keywords: ['AMA', 'adaptive MA', 'efficiency ratio'],
  group: AVERAGES,
  inputs: {
    length: lengthOf('Length', 10),
    fast: lengthOf('Fast length', 2),
    slow: lengthOf('Slow length', 30),
    color: colorOf('Color', PURPLE),
    width: widthOf('Line width'),
  },
  validate: ({ fast, slow }) => (fast < slow ? null : text('The fast length has to be below the slow one')),
  warmup: ({ length, slow }) => length + 5 * slow,
  pane: 'main',
  plots: { value: { type: 'line', color: 'color', width: 'width' } },
  calculate(bars, { length, fast, slow }, { complete }, memory) {
    const closes = closesOf(bars);
    const [quick, calm] = [2 / (fast + 1), 2 / (slow + 1)];
    const ways = beginningAt(memory, 1, moves(memory, closes).map(Math.abs), (known) => mean(memory, known, length));
    const own = memory.keep({ average: NaN, unknown: complete ? 0 : 1 }); // `unknown` is the weight of the start
    return {
      value: moves(memory, closes, length).map((move, i) => {
        // Starts with the close before the first full window. Others start with a mean, and soon nothing is left of either.
        if (Number.isNaN(move)) {
          own.average = closes[i]!;
          return NaN;
        }
        const factor = (ratio(Math.abs(move), ways[i]! * length) * (quick - calm) + calm) ** 2;
        own.average += factor * (closes[i]! - own.average);
        own.unknown *= 1 - factor;
        return own.unknown <= UNKNOWN_SHARE ? own.average : NaN;
      }),
    };
  },
});

/** The average of Legoux and Kouzis-Loukas: the weights are a bell that stands near the newest close. */
export const alma = /* @__PURE__ */ defineLive(
  {
    id: 'alma',
    name: 'ALMA',
    description: 'Arnaud Legoux moving average',
    keywords: ['Gaussian MA'],
    group: AVERAGES,
    inputs: {
      length: lengthOf('Length', 9),
      offset: { type: 'number', label: 'Offset', default: 0.85, min: 0, max: 1 },
      sigma: { type: 'number', label: 'Sigma', default: 6, min: 0.1, max: 100 },
      color: colorOf('Color', BLUE),
      width: widthOf('Line width'),
    },
    warmup: ({ length }) => length - 1,
    pane: 'main',
    plots: { value: { type: 'line', color: 'color', width: 'width' } },
    calculate(bars, { length, offset, sigma }) {
      const top = offset * (length - 1);
      // The highest weight is 1, so not all of them can be 0, however narrow the bell is.
      const near = Math.abs(Math.round(top) - top);
      const distances = Array.from(
        { length },
        (_, i) => (((i - top) ** 2 - near ** 2) * sigma ** 2) / (2 * length ** 2),
      );
      const weights = distances.map((distance) => Math.exp(-distance));
      const all = weights.reduce((sum, weight) => sum + weight, 0);
      return {
        value: bars.map((_, i) => {
          if (i < length - 1) {
            return NaN;
          }
          let sum = 0;
          for (let place = 0; place < length; place++) {
            sum += weights[place]! * bars[i - length + 1 + place]!.close;
          }
          return sum / all;
        }),
      };
    },
  },
  ({ length }) => ({ before: length - 1 }),
);

/** What a form offers as a source, from the prices of a bar. */
function priceOf({ open, high, low, close }: Bar, source: PriceName): number {
  if (source === 'median') {
    return (high + low) / 2;
  }
  if (source === 'typical') {
    return (high + low + close) / 3;
  }
  if (source === 'mean') {
    return (open + high + low + close) / 4;
  }
  return { open, high, low, close }[source];
}

/** One price for each bar, without any other bar. */
export const averagePrice = /* @__PURE__ */ defineLive(
  {
    id: 'average-price',
    name: 'Average price',
    description: 'Median, typical or average price of each bar',
    keywords: ['HL2', 'HLC3', 'OHLC4'],
    group: AVERAGES,
    inputs: {
      source: { type: 'source', label: 'Price', default: 'median' },
      color: colorOf('Color', ORANGE),
      width: widthOf('Line width'),
    },
    warmup: () => 0,
    pane: 'main',
    plots: { value: { type: 'line', color: 'color', width: 'width' } },
    calculate: (bars, { source }) => ({ value: bars.map((bar) => priceOf(bar, source)) }),
  },
  () => ({ before: 0 }),
);
