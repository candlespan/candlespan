// What the volume says about the moves.
import type { Bar } from '../types.ts';
import { simpleAverage } from './averages.ts';
import { defineLive } from './define-live.ts';
import type { Memory } from './memory.ts';
import { oneLine } from './one-line.ts';
import {
  BLUE,
  closesOf,
  colorOf,
  lengthOf,
  mediansOf,
  movesOf,
  ORANGE,
  PURPLE,
  ratio,
  TEAL,
  text,
  VOLUME,
  widthOf,
} from './parts.ts';
import { PERCENT_OSCILLATOR, percentOscillator } from './rates.ts';
import { exponential } from './running.ts';
import { moves, rates } from './stages.ts';
import { sumOf, volumesOf } from './traded.ts';
import { averageFrom, averageKnown } from './windows.ts';

/** The volume of each bar, all of it for a close at the high, less than nothing in the lower half of the bar. */
const flowsOf = (memory: Memory, name: string, bars: readonly Bar[]) =>
  volumesOf(memory, name, bars).map((volume, i) => {
    const { high, low, close } = bars[i]!;
    return ratio(close - low - (high - close), high - low) * volume;
  });

/** What the two sums share. */
const SUM = {
  group: VOLUME,
  inputs: { color: /* @__PURE__ */ colorOf('Color', BLUE), width: /* @__PURE__ */ widthOf('Line width') },
  warmup: () => 0,
  pane: 'own',
  decimals: 0,
  plots: { value: { type: 'line', color: 'color', width: 'width' } },
} as const;

/** Chaikin's line. */
export const accumulationDistribution = /* @__PURE__ */ defineLive({
  id: 'accumulation-distribution',
  name: 'A/D',
  description: 'Accumulation/distribution line',
  keywords: ['ADL', 'Chaikin'],
  ...SUM,
  calculate: (bars, _, __, memory) => ({ value: sumOf(memory, flowsOf(memory, 'A/D', bars)) }),
});

/** Like OBV, but a small move takes only a small part of the volume. */
export const priceVolumeTrend = /* @__PURE__ */ defineLive({
  id: 'price-volume-trend',
  name: 'PVT',
  description: 'Price and volume trend',
  keywords: ['VPT'],
  ...SUM,
  decimals: 2,
  calculate(bars, _, __, memory) {
    const percents = rates(memory, closesOf(bars));
    // No rate at the first bar, and none from a price of 0.
    return {
      value: sumOf(
        memory,
        volumesOf(memory, 'PVT', bars).map((volume, i) => (volume * (percents[i]! || 0)) / 100),
      ),
    };
  },
});

export const chaikinMoneyFlow = /* @__PURE__ */ oneLine(
  {
    id: 'chaikin-money-flow',
    name: 'CMF',
    description: 'Chaikin money flow',
    keywords: ['Chaikin'],
    group: VOLUME,
    length: 20,
    color: TEAL,
    levels: [0],
    decimals: 2,
  },
  (length) => length - 1,
  (bars, length, _, memory) => {
    const volumes = simpleAverage(volumesOf(memory, 'CMF', bars), length);
    return simpleAverage(flowsOf(memory, 'CMF', bars), length).map((flow, i) => ratio(flow, volumes[i]!));
  },
  (length) => ({ before: length - 1, block: length }),
);

/** The distance of two averages of the accumulation/distribution line. */
export const chaikinOscillator = /* @__PURE__ */ defineLive({
  id: 'chaikin-oscillator',
  name: 'Chaikin Oscillator',
  description: 'Momentum of accumulation/distribution',
  keywords: ['CHO', 'A/D oscillator'],
  group: VOLUME,
  inputs: {
    fast: lengthOf('Fast length', 3),
    slow: lengthOf('Slow length', 10),
    color: colorOf('Color', PURPLE),
    width: widthOf('Line width'),
  },
  validate: ({ fast, slow }) => (fast < slow ? null : text('The fast length has to be below the slow one')),
  warmup: ({ slow }) => 12 * slow,
  pane: 'own',
  levels: [0],
  decimals: 0,
  plots: { value: { type: 'line', color: 'color', width: 'width' } },
  calculate(bars, { fast, slow }, _, memory) {
    const line = sumOf(memory, flowsOf(memory, 'Chaikin Oscillator', bars));
    const calm = averageKnown(line, (known) => exponential(memory, known, slow));
    return {
      value: averageKnown(line, (known) => exponential(memory, known, fast)).map((quick, i) => quick - calm[i]!),
    };
  },
});

/** Elder's force index: the move by the volume behind it, smoothed. */
export const forceIndex = /* @__PURE__ */ oneLine(
  {
    id: 'force-index',
    name: 'Force Index',
    description: 'Move times volume',
    keywords: ['EFI', 'Elder force index'],
    group: VOLUME,
    length: 13,
    color: ORANGE,
    levels: [0],
    decimals: 2,
  },
  (length) => 12 * length,
  (bars, length, _, memory) => {
    const volumes = volumesOf(memory, 'Force Index', bars);
    const forces = moves(memory, closesOf(bars)).map((move, i) => move * volumes[i]!);
    return averageKnown(forces, (known) => exponential(memory, known, length));
  },
);

/** Arms' ease of movement: how far the middle of the bar has moved, by the volume that a point of its range took. */
export const easeOfMovement = /* @__PURE__ */ defineLive(
  {
    id: 'ease-of-movement',
    name: 'EOM',
    description: 'Ease of movement',
    keywords: ['EMV', 'Arms'],
    group: VOLUME,
    inputs: {
      length: lengthOf('Length', 14),
      // Only so that the numbers can be read.
      divisor: { type: 'integer', label: 'Volume divisor', default: 10_000, min: 1, max: 1_000_000_000 },
      color: colorOf('Color', TEAL),
      width: widthOf('Line width'),
    },
    warmup: ({ length }) => length,
    pane: 'own',
    levels: [0],
    plots: { value: { type: 'line', color: 'color', width: 'width' } },
    calculate(bars, { length, divisor }, _, memory) {
      const volumes = volumesOf(memory, 'EOM', bars);
      const eases = movesOf(mediansOf(bars)).map((move, i) =>
        ratio(move * (bars[i]!.high - bars[i]!.low) * divisor, volumes[i]!),
      );
      // From the second bar on: a move needs a bar before it.
      return { value: averageFrom(1, eases, (known) => simpleAverage(known, length)) };
    },
  },
  ({ length }) => ({ before: length, block: length }),
);

/** A MACD of the volume in percent. */
export const volumeOscillator = /* @__PURE__ */ defineLive({
  id: 'volume-oscillator',
  name: 'PVO',
  description: 'Percentage volume oscillator',
  keywords: ['volume oscillator'],
  group: VOLUME,
  ...PERCENT_OSCILLATOR,
  calculate: (bars, inputs, _, memory) => percentOscillator(memory, volumesOf(memory, 'PVO', bars), inputs),
});
