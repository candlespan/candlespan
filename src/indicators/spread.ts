// How wide the prices lie: more measures of volatility.
import { isCalendarInterval, parseInterval } from '../interval.ts';
import { simpleAverage } from './averages.ts';
import { tradedBarsOfDay } from './days.ts';
import { defineLive } from './define-live.ts';
import type { About } from './define.ts';
import { oneLine } from './one-line.ts';
import { BLUE, closesOf, colorOf, lengthOf, ORANGE, PINK, PURPLE, ratio, TEAL, VOLATILITY, widthOf } from './parts.ts';
import { exponential } from './running.ts';
import { meanKnown, windowed } from './stages.ts';
import { trueRange } from './true-range.ts';
import { around, band, BAND } from './volatility.ts';
import { averageFrom, averageKnown, deviation, highest, lowest } from './windows.ts';

/** What the two that follow from Bollinger's bands share. */
const OF_BANDS = {
  group: VOLATILITY,
  inputs: {
    length: /* @__PURE__ */ lengthOf('Length', 20),
    deviations: { type: 'number', label: 'Standard deviations', default: 2, min: 0.1, max: 20 },
    color: /* @__PURE__ */ colorOf('Color', BLUE),
    width: /* @__PURE__ */ widthOf('Line width'),
  },
  warmup: ({ length }: { readonly length: number }) => length - 1,
  pane: 'own',
  plots: { value: { type: 'line', color: 'color', width: 'width' } },
} as const;

export const percentB = /* @__PURE__ */ defineLive(
  {
    id: 'percent-b',
    name: 'BB %B',
    description: 'Where the price is between the Bollinger Bands',
    keywords: ['percent B'],
    ...OF_BANDS,
    levels: [0, 1],
    decimals: 2,
    calculate(bars, { length, deviations }) {
      const closes = closesOf(bars);
      const means = simpleAverage(closes, length);
      const widths = deviation(closes, length, means);
      const [top, bottom] = [highest(closes, length), lowest(closes, length)];
      // Of equal closes the deviation can be a rounding error, and a share of it would be anything.
      return {
        value: closes.map((close, i) =>
          top[i] === bottom[i] ? 0.5 : 0.5 + (close - means[i]!) / (2 * deviations * widths[i]!),
        ),
      };
    },
  },
  ({ length }) => ({ before: length - 1, block: length }),
);

/** In percent of the middle one. Others give it as a share. */
export const bandwidth = /* @__PURE__ */ defineLive(
  {
    id: 'bandwidth',
    name: 'BBW',
    description: 'How far the Bollinger Bands are apart, %',
    keywords: ['Bollinger BandWidth'],
    ...OF_BANDS,
    decimals: 2,
    calculate(bars, { length, deviations }) {
      const closes = closesOf(bars);
      const means = simpleAverage(closes, length);
      return {
        value: deviation(closes, length, means).map(
          (width, i) => 100 * ratio(2 * deviations * width, Math.abs(means[i]!)),
        ),
      };
    },
  },
  ({ length }) => ({ before: length - 1, block: length }),
);

/** Of the closes, divided by the length as for Bollinger's bands. */
export const standardDeviation = /* @__PURE__ */ oneLine(
  {
    id: 'standard-deviation',
    name: 'StdDev',
    description: 'Standard deviation of the price',
    keywords: ['SD', 'sigma'],
    group: VOLATILITY,
    length: 20,
    color: TEAL,
  },
  (length) => length - 1,
  (bars, length) => {
    const closes = closesOf(bars);
    return deviation(closes, length, simpleAverage(closes, length));
  },
  (length) => ({ before: length - 1, block: length }),
);

function barsOfYear(about: About, days: number): number {
  if (!isCalendarInterval(about.interval)) {
    return days * tradedBarsOfDay(about);
  }
  const { count, unit } = parseInterval(about.interval);
  return { D: days, W: 52, M: 12 }[unit as 'D' | 'W' | 'M'] / count;
}

/** The deviation of the logarithms of the moves, for a year, in percent. */
export const historicalVolatility = /* @__PURE__ */ defineLive(
  {
    id: 'historical-volatility',
    name: 'HV',
    description: 'Historical volatility for a year, %',
    keywords: ['realized volatility', 'statistical volatility'],
    group: VOLATILITY,
    inputs: {
      // Of one move there is no deviation.
      length: { type: 'integer', label: 'Length', default: 20, min: 2, max: 500 },
      days: { type: 'integer', label: 'Trading days of a year', default: 252, min: 1, max: 366 },
      color: colorOf('Color', PURPLE),
      width: widthOf('Line width'),
    },
    warmup: ({ length }) => length,
    pane: 'own',
    decimals: 2,
    plots: { value: { type: 'line', color: 'color', width: 'width' } },
    calculate(bars, { length, days }, about) {
      const moves = bars.map(({ close }, i) => Math.log(close / (bars[i - 1]?.close ?? NaN)));
      // An estimate for more moves than these, so divided by one less.
      const scale = 100 * Math.sqrt((barsOfYear(about, days) * length) / (length - 1));
      return {
        value: averageFrom(1, moves, (known) => deviation(known, length, simpleAverage(known, length))).map(
          (each) => each * scale,
        ),
      };
    },
  },
  ({ length }) => ({ before: length, block: length }),
);

/** A mean, and lines some percent above and below it. */
export const envelopes = /* @__PURE__ */ defineLive(
  {
    id: 'envelopes',
    name: 'Envelopes',
    description: 'Moving average envelopes',
    keywords: ['ENV', 'MA envelope', 'percent bands'],
    group: VOLATILITY,
    inputs: {
      length: lengthOf('Length', 20),
      percent: { type: 'number', label: 'Distance, %', default: 2.5, min: 0.01, max: 100 },
      ...band(TEAL),
    },
    warmup: ({ length }) => length - 1,
    pane: 'main',
    ...BAND,
    calculate(bars, { length, percent }) {
      const middle = simpleAverage(closesOf(bars), length);
      return around(
        middle,
        middle.map((value) => (Math.abs(value) * percent) / 100),
      );
    },
  },
  ({ length }) => ({ before: length - 1, block: length }),
);

/** Dreiss' choppiness: the way that the price went by the way that it has come, as a logarithm. 100 goes nowhere. */
export const choppiness = /* @__PURE__ */ defineLive(
  {
    id: 'choppiness',
    name: 'CHOP',
    description: 'Choppiness index',
    keywords: ['sideways market'],
    group: VOLATILITY,
    // The logarithm of 1 is 0.
    inputs: {
      length: { type: 'integer', label: 'Length', default: 14, min: 2, max: 500 },
      color: colorOf('Color', ORANGE),
      width: widthOf('Line width'),
    },
    warmup: ({ length }) => length,
    pane: 'own',
    range: { min: 0, max: 100 },
    levels: [38.2, 61.8],
    decimals: 1,
    plots: { value: { type: 'line', color: 'color', width: 'width' } },
    calculate(bars, { length }) {
      const [top, bottom] = [
        highest(
          bars.map(({ high }) => high),
          length,
        ),
        lowest(
          bars.map(({ low }) => low),
          length,
        ),
      ];
      return {
        value: simpleAverage(trueRange(bars), length).map((range, i) => {
          const height = top[i]! - bottom[i]!;
          return height === 0 ? 100 : (100 * Math.log10((range * length) / height)) / Math.log10(length);
        }),
      };
    },
  },
  ({ length }) => ({ before: length, block: length }),
);

/** Dorsey's mass index: the average range by its own average, summed. Above 27 and then below 26.5 a turn is near. */
export const massIndex = /* @__PURE__ */ defineLive({
  id: 'mass-index',
  name: 'Mass Index',
  description: 'Whether the range of the bars grows',
  keywords: ['Dorsey', 'reversal bulge'],
  group: VOLATILITY,
  inputs: {
    smoothing: lengthOf('EMA length', 9),
    length: lengthOf('Length', 25),
    color: colorOf('Color', PINK),
    width: widthOf('Line width'),
  },
  warmup: ({ smoothing, length }) => 16 * smoothing + length,
  pane: 'own',
  levels: [26.5, 27],
  decimals: 2,
  plots: { value: { type: 'line', color: 'color', width: 'width' } },
  calculate(bars, { smoothing, length }, _, memory) {
    const average = (values: readonly number[]) =>
      averageKnown(values, (known) => exponential(memory, known, smoothing));
    const once = average(bars.map(({ high, low }) => high - low));
    const twice = average(once);
    const ratios = once.map((range, i) => ratio(range, twice[i]!, 1));
    return { value: meanKnown(memory, ratios, length).map((mean) => mean * length) };
  },
});

/** Martin's ulcer index: how deep, in percent, the closes were below the highest one before them. The deep ones count more. */
export const ulcerIndex = /* @__PURE__ */ oneLine(
  {
    id: 'ulcer-index',
    name: 'Ulcer',
    description: 'Ulcer index',
    keywords: ['UI', 'drawdown'],
    group: VOLATILITY,
    length: 14,
    color: PINK,
    decimals: 2,
  },
  (length) => 2 * length - 2,
  (bars, length, _, memory) => {
    const closes = closesOf(bars);
    const depths = windowed(memory, closes, length - 1, (all) => highest(all, length)).map(
      (top, i) => (100 * ratio(closes[i]! - top, Math.abs(top))) ** 2,
    );
    return meanKnown(memory, depths, length).map(Math.sqrt);
  },
);
