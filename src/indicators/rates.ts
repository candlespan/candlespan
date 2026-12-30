// How fast the price goes: its rate of change, and what others have made of it.
import { defineLive } from './define-live.ts';
import type { Memory } from './memory.ts';
import { repeated } from './more-averages.ts';
import { oneLine } from './one-line.ts';
import {
  BLUE,
  closesOf,
  colorOf,
  lengthOf,
  MOMENTUM,
  movesOf,
  ORANGE,
  PURPLE,
  ratesOf,
  ratio,
  TEAL,
  text,
  widthOf,
} from './parts.ts';
import { exponential } from './running.ts';
import { meanKnown, rates, windowed } from './stages.ts';
import { averageKnown, weightedAverage } from './windows.ts';

/** Difference and not quotient: both are in use, and this one is in the unit of the price. */
export const momentum = /* @__PURE__ */ oneLine(
  {
    id: 'momentum',
    name: 'Momentum',
    description: 'How far the price has moved',
    keywords: ['MOM'],
    group: MOMENTUM,
    length: 10,
    color: BLUE,
    levels: [0],
  },
  (length) => length,
  (bars, length) => movesOf(closesOf(bars), length),
  (length) => ({ before: length }),
);

/** The same in percent of the older close. */
export const roc = /* @__PURE__ */ oneLine(
  {
    id: 'roc',
    name: 'ROC',
    description: 'Rate of change',
    keywords: ['percent change'],
    group: MOMENTUM,
    length: 9,
    color: TEAL,
    levels: [0],
    decimals: 2,
  },
  (length) => length,
  (bars, length) => ratesOf(closesOf(bars), length),
  (length) => ({ before: length }),
);

/** Hutson's TRIX: by how many percent the EMA of the EMA of the EMA has moved since the bar before. */
export const trix = /* @__PURE__ */ defineLive({
  id: 'trix',
  name: 'TRIX',
  description: 'Rate of change of a triple EMA',
  keywords: ['triple exponential average'],
  group: MOMENTUM,
  inputs: {
    length: lengthOf('Length', 15),
    signal: lengthOf('Signal length', 9),
    color: colorOf('Color', BLUE),
    signalColor: colorOf('Signal color', ORANGE),
    width: widthOf('Line width'),
  },
  warmup: ({ length, signal }) => 12 * length + 8 * signal,
  pane: 'own',
  levels: [0],
  decimals: 4,
  plots: {
    value: { type: 'line', color: 'color', width: 'width' },
    signal: { type: 'line', color: 'signalColor', width: 'width' },
  },
  calculate(bars, { length, signal }, _, memory) {
    const value = rates(memory, repeated(memory, closesOf(bars), length)[2]);
    return { value, signal: averageKnown(value, (known) => exponential(memory, known, signal)) };
  },
});

/** The distance of a fast and a slow EMA in percent of the slow one, the EMA of that, and the distance of the two. */
export function percentOscillator(
  memory: Memory,
  values: readonly number[],
  { fast, slow, signal: length }: { readonly fast: number; readonly slow: number; readonly signal: number },
): { value: number[]; signal: number[]; histogram: number[] } {
  const lagging = averageKnown(values, (known) => exponential(memory, known, slow));
  const value = averageKnown(values, (known) => exponential(memory, known, fast)).map(
    (each, i) => 100 * ratio(each - lagging[i]!, Math.abs(lagging[i]!)),
  );
  const signal = averageKnown(value, (known) => exponential(memory, known, length));
  return { value, signal, histogram: value.map((each, i) => each - signal[i]!) };
}

/** What the oscillator of the price and that of the volume share. */
export const PERCENT_OSCILLATOR = {
  inputs: {
    fast: /* @__PURE__ */ lengthOf('Fast length', 12),
    slow: /* @__PURE__ */ lengthOf('Slow length', 26),
    signal: /* @__PURE__ */ lengthOf('Signal length', 9),
    color: /* @__PURE__ */ colorOf('Color', BLUE),
    signalColor: /* @__PURE__ */ colorOf('Signal color', ORANGE),
    width: /* @__PURE__ */ widthOf('Line width'),
  },
  validate: ({ fast, slow }: { readonly fast: number; readonly slow: number }) =>
    fast < slow ? null : text('The fast length has to be below the slow one'),
  warmup: ({ slow, signal }: { readonly slow: number; readonly signal: number }) => 8 * slow + 5 * signal,
  pane: 'own',
  decimals: 2,
  plots: {
    histogram: { type: 'columns' },
    value: { type: 'line', color: 'color', width: 'width' },
    signal: { type: 'line', color: 'signalColor', width: 'width' },
  },
} as const;

/** A MACD in percent, which can be compared between symbols. */
export const ppo = /* @__PURE__ */ defineLive({
  id: 'ppo',
  name: 'PPO',
  description: 'Percentage price oscillator',
  keywords: ['MACD in percent'],
  group: MOMENTUM,
  ...PERCENT_OSCILLATOR,
  calculate: (bars, inputs, _, memory) => percentOscillator(memory, closesOf(bars), inputs),
});

/** Coppock's curve: a WMA of two rates of change. He took months. */
export const coppock = /* @__PURE__ */ defineLive({
  id: 'coppock',
  name: 'Coppock',
  description: 'Coppock curve',
  keywords: ['Coppock guide'],
  group: MOMENTUM,
  inputs: {
    long: lengthOf('Long ROC length', 14),
    short: lengthOf('Short ROC length', 11),
    length: lengthOf('WMA length', 10),
    color: colorOf('Color', PURPLE),
    width: widthOf('Line width'),
  },
  warmup: ({ long, short, length }) => Math.max(long, short) + length - 1,
  pane: 'own',
  levels: [0],
  decimals: 2,
  plots: { value: { type: 'line', color: 'color', width: 'width' } },
  calculate(bars, { long, short, length }, _, memory) {
    const closes = closesOf(bars);
    const quick = rates(memory, closes, short);
    const sums = rates(memory, closes, long).map((rate, i) => rate + quick[i]!);
    return {
      value: averageKnown(sums, (known) => windowed(memory, known, length - 1, (all) => weightedAverage(all, length))),
    };
  },
});

/** Pring's "know sure thing": four rates of change, each smoothed, the longest one counts most. */
export const kst = /* @__PURE__ */ defineLive({
  id: 'kst',
  name: 'KST',
  description: 'Know sure thing',
  keywords: ['Pring', 'summed rate of change'],
  group: MOMENTUM,
  inputs: {
    rate1: lengthOf('ROC length 1', 10),
    rate2: lengthOf('ROC length 2', 15),
    rate3: lengthOf('ROC length 3', 20),
    rate4: lengthOf('ROC length 4', 30),
    mean1: lengthOf('SMA length 1', 10),
    mean2: lengthOf('SMA length 2', 10),
    mean3: lengthOf('SMA length 3', 10),
    mean4: lengthOf('SMA length 4', 15),
    signal: lengthOf('Signal length', 9),
    color: colorOf('Color', TEAL),
    signalColor: colorOf('Signal color', ORANGE),
    width: widthOf('Line width'),
  },
  warmup: ({ rate1, rate2, rate3, rate4, mean1, mean2, mean3, mean4, signal }) =>
    Math.max(rate1 + mean1, rate2 + mean2, rate3 + mean3, rate4 + mean4) + signal - 2,
  pane: 'own',
  levels: [0],
  decimals: 2,
  plots: {
    value: { type: 'line', color: 'color', width: 'width' },
    signal: { type: 'line', color: 'signalColor', width: 'width' },
  },
  calculate(bars, { rate1, rate2, rate3, rate4, mean1, mean2, mean3, mean4, signal }, _, memory) {
    const closes = closesOf(bars);
    const parts = (
      [
        [rate1, mean1],
        [rate2, mean2],
        [rate3, mean3],
        [rate4, mean4],
      ] as const
    ).map(([back, length]) => meanKnown(memory, rates(memory, closes, back), length));
    const value = closes.map((_, i) => parts.reduce((sum, part, place) => sum + (place + 1) * part[i]!, 0));
    return { value, signal: meanKnown(memory, value, signal) };
  },
});
