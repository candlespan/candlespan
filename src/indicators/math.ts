// What our own indicators calculate with, for those of a page. Pure functions without a chart, so they run on a server too.
import type { PriceName } from '../controls/inputs.ts';
import type { Bar } from '../types.ts';

export type { PriceName } from '../controls/inputs.ts';
export type { Bar } from '../types.ts';
export { exponentialAverage, relativeStrength, simpleAverage } from './averages.ts';
export { trueRange, wilderAverage } from './true-range.ts';
export { averageKnown, deviation, highest, lowest, weightedAverage } from './windows.ts';

const PRICES: Readonly<Record<PriceName, (bar: Bar) => number>> = {
  open: ({ open }) => open,
  high: ({ high }) => high,
  low: ({ low }) => low,
  close: ({ close }) => close,
  median: ({ high, low }) => (high + low) / 2,
  typical: ({ high, low, close }) => (high + low + close) / 3,
  mean: ({ open, high, low, close }) => (open + high + low + close) / 4,
};

/** One price per bar. `name` is the value of an input of the type 'source'. */
export const pricesOf = (bars: readonly Bar[], name: PriceName): number[] => bars.map(PRICES[name]);
