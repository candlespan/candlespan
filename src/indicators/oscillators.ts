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
  MOMENTUM,
  movesOf,
  ORANGE,
  PINK,
  PURPLE,
  ratio,
  TEAL,
  widthOf,
} from './parts.ts';
import { exponential, strength } from './running.ts';
import { beginningAt, mean, meanKnown, moves, ranges, rates, windowed } from './stages.ts';
import { averageFrom, averageKnown, highest, lowest } from './windows.ts';

/** Where each value is among the last ones, 0 to 1, a half where they are all the same. */
function placeAmong(values: readonly number[], length: number): number[] {
  const [top, bottom] = [highest(values, length), lowest(values, length)];
  return values.map((value, i) => ratio(value - bottom[i]!, top[i]! - bottom[i]!, 0.5));
}

/** Chande and Kroll: a stochastic of the RSI in place of the price. */
export const stochasticRsi = /* @__PURE__ */ defineLive({
  id: 'stochastic-rsi',
  name: 'Stoch RSI',
  description: 'Stochastic RSI',
  keywords: ['StochRSI'],
  group: MOMENTUM,
  inputs: {
    rsiLength: lengthOf('RSI length', 14),
    length: lengthOf('Stochastic length', 14),
    smoothing: lengthOf('%K smoothing', 3),
    signal: lengthOf('%D length', 3),
    kColor: colorOf('%K color', BLUE),
    dColor: colorOf('%D color', ORANGE),
    width: widthOf('Line width'),
  },
  warmup: ({ rsiLength, length, smoothing, signal }) => 12 * rsiLength + length + smoothing + signal,
  pane: 'own',
  range: { min: 0, max: 100 },
  levels: [20, 80],
  decimals: 1,
  plots: {
    k: { type: 'line', color: 'kColor', width: 'width' },
    d: { type: 'line', color: 'dColor', width: 'width' },
  },
  calculate(bars, { rsiLength, length, smoothing, signal }, { complete }, memory) {
    const places = averageKnown(strength(memory, closesOf(bars), rsiLength, complete), (known) =>
      windowed(memory, known, length - 1, (all) => placeAmong(all, length)),
    );
    const k = meanKnown(
      memory,
      places.map((place) => 100 * place),
      smoothing,
    );
    return { k, d: meanKnown(memory, k, signal) };
  },
});

/** Williams' awesome oscillator: a fast less a slow mean of the median prices. A column has its color by the one before it. */
export const awesomeOscillator = /* @__PURE__ */ defineLive({
  id: 'awesome-oscillator',
  name: 'AO',
  description: 'Awesome oscillator',
  keywords: ['Bill Williams'],
  group: MOMENTUM,
  inputs: {
    fast: lengthOf('Fast length', 5),
    slow: lengthOf('Slow length', 34),
    upColor: colorOf('Up color', TEAL),
    downColor: colorOf('Down color', PINK),
  },
  // One more for the first color.
  warmup: ({ fast, slow }) => Math.max(fast, slow),
  pane: 'own',
  plots: { value: { type: 'columns', color: 'upColor' } },
  calculate(bars, { fast, slow }, _, memory) {
    const prices = mediansOf(bars);
    const calm = mean(memory, prices, slow);
    const values = mean(memory, prices, fast).map((quick, i) => quick - calm[i]!);
    return { value: { values, colors: moves(memory, values).map((move) => (move < 0 ? 'downColor' : null)) } };
  },
});

/** Williams' ultimate oscillator: which part of the range the buyers had, over three lengths. The shortest one counts four times. */
export const ultimateOscillator = /* @__PURE__ */ defineLive({
  id: 'ultimate-oscillator',
  name: 'UO',
  description: 'Ultimate oscillator',
  keywords: ['Larry Williams'],
  group: MOMENTUM,
  inputs: {
    short: lengthOf('Short length', 7),
    middle: lengthOf('Middle length', 14),
    long: lengthOf('Long length', 28),
    color: colorOf('Color', PURPLE),
    width: widthOf('Line width'),
  },
  warmup: ({ short, middle, long }) => Math.max(short, middle, long),
  pane: 'own',
  range: { min: 0, max: 100 },
  levels: [30, 70],
  decimals: 1,
  plots: { value: { type: 'line', color: 'color', width: 'width' } },
  calculate(bars, { short, middle, long }, _, memory) {
    const heights = ranges(memory, bars);
    const pressures = windowed(memory, bars, 1, (all) =>
      all.map(({ low, close }, i) => close - Math.min(low, all[i - 1]?.close ?? NaN)),
    );
    const shares = [short, middle, long].map((length) => {
      // From the second bar on: the first one has no close before it.
      const smooth = (values: readonly number[]) =>
        beginningAt(memory, 1, values, (known) => mean(memory, known, length));
      const range = smooth(heights);
      return smooth(pressures).map((pressure, i) => ratio(pressure, range[i]!, 0.5));
    });
    return { value: bars.map((_, i) => (100 * (4 * shares[0]![i]! + 2 * shares[1]![i]! + shares[2]![i]!)) / 7) };
  },
});

/** Blau's true strength index: the moves by the size of the moves, both smoothed twice. */
export const trueStrength = /* @__PURE__ */ defineLive({
  id: 'true-strength-index',
  name: 'TSI',
  description: 'True strength index',
  keywords: ['Blau', 'ergodic'],
  group: MOMENTUM,
  inputs: {
    long: lengthOf('Long length', 25),
    short: lengthOf('Short length', 13),
    signal: lengthOf('Signal length', 13),
    color: colorOf('Color', BLUE),
    signalColor: colorOf('Signal color', ORANGE),
    width: widthOf('Line width'),
  },
  warmup: ({ long, short, signal }) => 8 * long + 8 * short + 5 * signal,
  pane: 'own',
  levels: [0],
  decimals: 2,
  plots: {
    value: { type: 'line', color: 'color', width: 'width' },
    signal: { type: 'line', color: 'signalColor', width: 'width' },
  },
  calculate(bars, { long, short, signal }, _, memory) {
    const average = (values: readonly number[], length: number) =>
      averageKnown(values, (known) => exponential(memory, known, length));
    const all = moves(memory, closesOf(bars));
    const sizes = average(average(all.map(Math.abs), long), short);
    const value = average(average(all, long), short).map((move, i) => 100 * ratio(move, sizes[i]!));
    return { value, signal: average(value, signal) };
  },
});

/** Chande's momentum oscillator: the gains less the losses, by all moves. Like an RSI, but from -100 to 100 and without a memory. */
export const chandeMomentum = /* @__PURE__ */ oneLine(
  {
    id: 'chande-momentum',
    name: 'CMO',
    description: 'Chande momentum oscillator',
    keywords: ['Chande'],
    group: MOMENTUM,
    length: 9,
    color: TEAL,
    range: { min: -100, max: 100 },
    levels: [-50, 50],
    decimals: 1,
  },
  (length) => length,
  (bars, length) => {
    const moves = movesOf(closesOf(bars));
    const mean = (values: number[]) => averageFrom(1, values, (known) => simpleAverage(known, length));
    const sizes = mean(moves.map(Math.abs));
    return mean(moves).map((move, i) => 100 * ratio(move, sizes[i]!));
  },
  (length) => ({ before: length, block: length }),
);

/** For how many bars in a row the close has gone up, below 0 down. 0 after a bar without a move. */
function streaks(memory: Memory, values: readonly number[]): number[] {
  const own = memory.keep({ streak: 0 });
  return moves(memory, values).map(
    (move) => (own.streak = move > 0 ? Math.max(own.streak, 0) + 1 : move < 0 ? Math.min(own.streak, 0) - 1 : 0),
  );
}

/** Which part of the last `length` values, in percent, is below this one. */
const rankOf = (values: readonly number[], length: number) =>
  values.map((value, i) => {
    if (Number.isNaN(value) || Number.isNaN(values[i - length] ?? NaN)) {
      return NaN;
    }
    let below = 0;
    for (let back = 1; back <= length; back++) {
      if (values[i - back]! < value) {
        below++;
      }
    }
    return (100 * below) / length;
  });

/** Connors' RSI: the mean of a short RSI, the RSI of the streak, and the rank of the last move. */
export const connorsRsi = /* @__PURE__ */ defineLive({
  id: 'connors-rsi',
  name: 'Connors RSI',
  description: 'RSI, streak and rank of the last move',
  keywords: ['CRSI'],
  group: MOMENTUM,
  inputs: {
    length: lengthOf('RSI length', 3),
    streak: lengthOf('Streak length', 2),
    rank: lengthOf('Rank length', 100),
    color: colorOf('Color', PURPLE),
    width: widthOf('Line width'),
  },
  warmup: ({ length, streak, rank }) => Math.max(12 * length, 12 * streak, rank + 1),
  pane: 'own',
  range: { min: 0, max: 100 },
  levels: [10, 90],
  decimals: 1,
  plots: { value: { type: 'line', color: 'color', width: 'width' } },
  calculate(bars, { length, streak, rank }, { complete }, memory) {
    const closes = closesOf(bars);
    const ofPrice = strength(memory, closes, length, complete);
    const ofStreak = strength(memory, streaks(memory, closes), streak, complete);
    return {
      value: windowed(memory, rates(memory, closes), rank, (all) => rankOf(all, rank)).map(
        (ofMove, i) => (ofPrice[i]! + ofStreak[i]! + ofMove) / 3,
      ),
    };
  },
});

/** Ehlers' Fisher transform: where the median price is among the last ones, stretched so that turns become sharp. */
export const fisherTransform = /* @__PURE__ */ defineLive({
  id: 'fisher-transform',
  name: 'Fisher',
  description: 'Fisher transform',
  keywords: ['Ehlers'],
  group: MOMENTUM,
  inputs: {
    length: lengthOf('Length', 9),
    color: colorOf('Color', BLUE),
    triggerColor: colorOf('Trigger color', ORANGE),
    width: widthOf('Line width'),
  },
  // Of each value two thirds go on, and of each result a half.
  warmup: ({ length }) => length + 60,
  pane: 'own',
  levels: [0],
  decimals: 2,
  plots: {
    fisher: { type: 'line', color: 'color', width: 'width' },
    trigger: { type: 'line', color: 'triggerColor', width: 'width' },
  },
  calculate(bars, { length }, _, memory) {
    const own = memory.keep({ value: 0, result: 0 });
    const fisher = windowed(memory, mediansOf(bars), length - 1, (all) => placeAmong(all, length)).map((place) => {
      if (Number.isNaN(place)) {
        return NaN;
      }
      // At 1 the logarithm has no end.
      const value = (own.value = Math.max(-0.999, Math.min(0.999, 0.66 * (place - 0.5) + 0.67 * own.value)));
      return (own.result = 0.5 * Math.log((1 + value) / (1 - value)) + 0.5 * own.result);
    });
    return { fisher, trigger: windowed(memory, fisher, 1, (all) => all.map((_, i) => all[i - 1] ?? NaN)) };
  },
});

/** An older close less the mean around it, so that cycles stay and the trend goes. At the bar that knows it, not drawn back. */
export const detrendedPrice = /* @__PURE__ */ oneLine(
  {
    id: 'detrended-price',
    name: 'DPO',
    description: 'Detrended price oscillator',
    keywords: ['cycle'],
    group: MOMENTUM,
    length: 20,
    color: PINK,
    levels: [0],
  },
  (length) => Math.max(length - 1, Math.floor(length / 2) + 1),
  (bars, length) => {
    const closes = closesOf(bars);
    return simpleAverage(closes, length).map((mean, i) => (closes[i - Math.floor(length / 2) - 1] ?? NaN) - mean);
  },
  (length) => ({ before: Math.max(length - 1, Math.floor(length / 2) + 1), block: length }),
);

/** Livshin's balance of power: how much of the range from the lowest to the highest price a bar has kept. A mean, as he advises. */
export const balanceOfPower = /* @__PURE__ */ oneLine(
  {
    id: 'balance-of-power',
    name: 'BOP',
    description: 'Balance of power',
    keywords: ['Livshin'],
    group: MOMENTUM,
    length: 14,
    color: TEAL,
    levels: [0],
    decimals: 2,
  },
  (length) => length - 1,
  (bars, length) =>
    simpleAverage(
      bars.map(({ open, high, low, close }) => ratio(close - open, high - low)),
      length,
    ),
  (length) => ({ before: length - 1, block: length }),
);
