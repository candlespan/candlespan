// Which way the price goes, and how surely.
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
  ORANGE,
  PINK,
  PURPLE,
  ratio,
  TEAL,
  TREND,
  widthOf,
} from './parts.ts';
import { exponential, wilder } from './running.ts';
import { ranges, windowed } from './stages.ts';
import { trueRange } from './true-range.ts';
import { averageFrom, highest, lowest, placesOfHighest, placesOfLowest } from './windows.ts';
import type { Bar } from '../types.ts';

/** How new the highest and the lowest price of the last `length` moves are: 100 at this bar, 0 at the oldest one. */
function agesOf(bars: readonly Bar[], length: number): { up: number[]; down: number[] } {
  const newness = (places: number[]) => places.map((at, i) => (100 * (length - (i - at))) / length);
  return {
    up: newness(
      placesOfHighest(
        bars.map(({ high }) => high),
        length + 1,
      ),
    ),
    down: newness(
      placesOfLowest(
        bars.map(({ low }) => low),
        length + 1,
      ),
    ),
  };
}

export const aroon = /* @__PURE__ */ defineLive(
  {
    id: 'aroon',
    name: 'Aroon',
    description: 'How new the last high and low are',
    keywords: ['Aroon up', 'Aroon down', 'Chande'],
    group: TREND,
    inputs: {
      length: lengthOf('Length', 25),
      upColor: colorOf('Up color', TEAL),
      downColor: colorOf('Down color', PINK),
      width: widthOf('Line width'),
    },
    warmup: ({ length }) => length,
    pane: 'own',
    range: { min: 0, max: 100 },
    levels: [30, 70],
    decimals: 1,
    plots: {
      up: { type: 'line', color: 'upColor', width: 'width' },
      down: { type: 'line', color: 'downColor', width: 'width' },
    },
    calculate: (bars, { length }) => agesOf(bars, length),
  },
  ({ length }) => ({ before: length }),
);

export const aroonOscillator = /* @__PURE__ */ oneLine(
  {
    ...{
      id: 'aroon-oscillator',
      name: 'Aroon Oscillator',
      description: 'Aroon up less Aroon down',
      keywords: ['Chande'],
      group: TREND,
    },
    ...{ length: 25, color: ORANGE, range: { min: -100, max: 100 }, levels: [0], decimals: 1 },
  },
  (length) => length,
  (bars, length) => {
    const { up, down } = agesOf(bars, length);
    return up.map((each, i) => each - down[i]!);
  },
  (length) => ({ before: length }),
);

/** The vortex of Botes and Siepman: from the low before to the high, and from the high before to the low, by the true range. */
export const vortex = /* @__PURE__ */ defineLive(
  {
    id: 'vortex',
    name: 'Vortex',
    description: 'Vortex indicator',
    keywords: ['VI+', 'VI-'],
    group: TREND,
    inputs: {
      length: lengthOf('Length', 14),
      plusColor: colorOf('+VI color', TEAL),
      minusColor: colorOf('-VI color', PINK),
      width: widthOf('Line width'),
    },
    warmup: ({ length }) => length,
    pane: 'own',
    levels: [1],
    plots: {
      plus: { type: 'line', color: 'plusColor', width: 'width' },
      minus: { type: 'line', color: 'minusColor', width: 'width' },
    },
    calculate(bars, { length }) {
      const mean = (values: number[]) => averageFrom(1, values, (known) => simpleAverage(known, length));
      const range = mean(trueRange(bars));
      const share = (moves: number[]) => mean(moves).map((move, i) => ratio(move, range[i]!, 1));
      return {
        plus: share(bars.map(({ high }, i) => Math.abs(high - (bars[i - 1]?.low ?? NaN)))),
        minus: share(bars.map(({ low }, i) => Math.abs(low - (bars[i - 1]?.high ?? NaN)))),
      };
    },
  },
  ({ length }) => ({ before: length, block: length }),
);

/** Williams' alligator: three smoothed averages of the median price, drawn ahead. While they are apart, there is a trend. */
export const alligator = /* @__PURE__ */ defineLive({
  id: 'alligator',
  name: 'Alligator',
  description: 'Jaw, teeth and lips of the trend',
  keywords: ['Bill Williams'],
  group: TREND,
  inputs: {
    jaw: lengthOf('Jaw length', 13),
    jawShift: lengthOf('Jaw shift', 8),
    teeth: lengthOf('Teeth length', 8),
    teethShift: lengthOf('Teeth shift', 5),
    lips: lengthOf('Lips length', 5),
    lipsShift: lengthOf('Lips shift', 3),
    jawColor: colorOf('Jaw color', BLUE),
    teethColor: colorOf('Teeth color', PINK),
    lipsColor: colorOf('Lips color', TEAL),
    width: widthOf('Line width'),
  },
  warmup: ({ jaw, teeth, lips }) => 12 * Math.max(jaw, teeth, lips),
  pane: 'main',
  plots: {
    jaw: { type: 'line', color: 'jawColor', width: 'width', ahead: 'jawShift' },
    teeth: { type: 'line', color: 'teethColor', width: 'width', ahead: 'teethShift' },
    lips: { type: 'line', color: 'lipsColor', width: 'width', ahead: 'lipsShift' },
  },
  calculate(bars, { jaw, teeth, lips }, _, memory) {
    const prices = mediansOf(bars);
    return {
      jaw: wilder(memory, prices, jaw),
      teeth: wilder(memory, prices, teeth),
      lips: wilder(memory, prices, lips),
    };
  },
});

/** What Elder's two indicators share: how far one price of a bar is from the average. */
const POWER = {
  group: TREND,
  inputs: { length: /* @__PURE__ */ lengthOf('Length', 13) },
  warmup: ({ length }: { readonly length: number }) => 8 * length,
  pane: 'own',
  plots: { value: { type: 'columns' } },
} as const;

const power = (memory: Memory, bars: readonly Bar[], prices: readonly number[], length: number) => {
  const average = exponential(memory, closesOf(bars), length);
  return { value: prices.map((price, i) => price - average[i]!) };
};

export const bullPower = /* @__PURE__ */ defineLive({
  id: 'bull-power',
  name: 'Bull Power',
  description: 'How far the high is above the average',
  keywords: ['Elder ray', 'bulls power'],
  ...POWER,
  calculate: (bars, { length }, _, memory) =>
    power(
      memory,
      bars,
      bars.map(({ high }) => high),
      length,
    ),
});

export const bearPower = /* @__PURE__ */ defineLive({
  id: 'bear-power',
  name: 'Bear Power',
  description: 'How far the low is below the average',
  keywords: ['Elder ray', 'bears power'],
  ...POWER,
  calculate: (bars, { length }, _, memory) =>
    power(
      memory,
      bars,
      bars.map(({ low }) => low),
      length,
    ),
});

/** LeBeau's exit: so many average true ranges below the highest and above the lowest price of the last bars. */
export const chandelierExit = /* @__PURE__ */ defineLive({
  id: 'chandelier-exit',
  name: 'Chandelier Exit',
  description: 'Stops below the high and above the low',
  keywords: ['CE', 'trailing stop', 'ATR stop'],
  group: TREND,
  inputs: {
    length: lengthOf('Length', 22),
    multiplier: { type: 'number', label: 'Multiplier', default: 3, min: 0.1, max: 50 },
    longColor: colorOf('Color for long', TEAL),
    shortColor: colorOf('Color for short', PURPLE),
    width: widthOf('Line width'),
  },
  warmup: ({ length }) => 12 * length,
  pane: 'main',
  plots: {
    long: { type: 'line', color: 'longColor', width: 'width' },
    short: { type: 'line', color: 'shortColor', width: 'width' },
  },
  calculate(bars, { length, multiplier }, _, memory) {
    const distance = wilder(memory, ranges(memory, bars), length).map((range) => multiplier * range);
    const top = windowed(
      memory,
      bars.map(({ high }) => high),
      length - 1,
      (all) => highest(all, length),
    );
    const bottom = windowed(
      memory,
      bars.map(({ low }) => low),
      length - 1,
      (all) => lowest(all, length),
    );
    return { long: top.map((high, i) => high - distance[i]!), short: bottom.map((low, i) => low + distance[i]!) };
  },
});
