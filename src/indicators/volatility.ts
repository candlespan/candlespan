import { simpleAverage } from './averages.ts';
import { defineLive } from './define-live.ts';
import { BLUE, closesOf, colorOf, lengthOf, opacityOf, ORANGE, PURPLE, TEAL, VOLATILITY, widthOf } from './parts.ts';
import { exponential, wilder } from './running.ts';
import { ranges } from './stages.ts';
import { deviation, highest, lowest } from './windows.ts';

/** The inputs of three lines with an area between the outer ones. */
/* @__NO_SIDE_EFFECTS__ */
export function band(color: string) {
  return {
    middleColor: colorOf('Middle color', ORANGE),
    bandColor: colorOf('Band color', color),
    fillColor: colorOf('Fill color', color),
    opacity: opacityOf('Fill opacity, %'),
    width: widthOf('Line width', 1),
  };
}

export const BAND = {
  plots: {
    middle: { type: 'line', color: 'middleColor', width: 'width' },
    upper: { type: 'line', color: 'bandColor', width: 'width' },
    lower: { type: 'line', color: 'bandColor', width: 'width' },
  },
  fills: [{ between: ['upper', 'lower'], color: 'fillColor', opacity: 'opacity' }],
} as const;

export const around = (middle: number[], distance: readonly number[]) => ({
  middle,
  upper: middle.map((value, i) => value + distance[i]!),
  lower: middle.map((value, i) => value - distance[i]!),
});

/** Bollinger's bands: the mean of the last closes, and lines some standard deviations of the same closes above and below it. */
export const bollingerBands = /* @__PURE__ */ defineLive(
  {
    id: 'bollinger-bands',
    name: 'BB',
    description: 'Bollinger Bands',
    keywords: ['BOLL', 'standard deviation'],
    group: VOLATILITY,
    inputs: {
      length: lengthOf('Length', 20),
      deviations: { type: 'number', label: 'Standard deviations', default: 2, min: 0.1, max: 20 },
      ...band(BLUE),
    },
    warmup: ({ length }) => length - 1,
    pane: 'main',
    ...BAND,
    calculate(bars, { length, deviations }) {
      const closes = closesOf(bars);
      const middle = simpleAverage(closes, length);
      return around(
        middle,
        deviation(closes, length, middle).map((each) => each * deviations),
      );
    },
  },
  ({ length }) => ({ before: length - 1, block: length }),
);

/** Keltner's channels as they are used today: an EMA of the close, and lines some average true ranges above and below it. */
export const keltnerChannels = /* @__PURE__ */ defineLive({
  id: 'keltner-channels',
  name: 'KC',
  description: 'Keltner Channels',
  keywords: ['ATR bands'],
  group: VOLATILITY,
  inputs: {
    length: lengthOf('Length', 20),
    multiplier: { type: 'number', label: 'Multiplier', default: 2, min: 0.1, max: 50 },
    atrLength: lengthOf('ATR length', 10),
    ...band(TEAL),
  },
  warmup: ({ length, atrLength }) => Math.max(8 * length, 12 * atrLength),
  pane: 'main',
  ...BAND,
  calculate(bars, { length, multiplier, atrLength }, _, memory) {
    const distance = wilder(memory, ranges(memory, bars), atrLength).map((range) => range * multiplier);
    return around(exponential(memory, closesOf(bars), length), distance);
  },
});

/** Donchian's channels: the highest and the lowest price of the last bars, this one too, and their middle. */
export const donchianChannels = /* @__PURE__ */ defineLive(
  {
    id: 'donchian-channels',
    name: 'DC',
    description: 'Donchian Channels',
    keywords: ['price channel'],
    group: VOLATILITY,
    inputs: { length: lengthOf('Length', 20), ...band(PURPLE) },
    warmup: ({ length }) => length - 1,
    pane: 'main',
    ...BAND,
    calculate(bars, { length }) {
      const upper = highest(
        bars.map((bar) => bar.high),
        length,
      );
      const lower = lowest(
        bars.map((bar) => bar.low),
        length,
      );
      return { middle: upper.map((top, i) => (top + lower[i]!) / 2), upper, lower };
    },
  },
  ({ length }) => ({ before: length - 1 }),
);

/** Wilder's average true range: how far the price moves in a bar, gaps included. */
export const atr = /* @__PURE__ */ defineLive({
  id: 'atr',
  name: 'ATR',
  description: 'Average true range',
  group: VOLATILITY,
  inputs: { length: lengthOf('Length', 14), color: colorOf('Color', PURPLE), width: widthOf('Line width') },
  warmup: ({ length }) => 12 * length,
  pane: 'own',
  plots: { value: { type: 'line', color: 'color', width: 'width' } },
  calculate: (bars, { length }, _, memory) => ({ value: wilder(memory, ranges(memory, bars), length) }),
});
