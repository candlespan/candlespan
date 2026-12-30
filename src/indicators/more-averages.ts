import { simpleAverage } from './averages.ts';
import { defineLive, type Reach } from './define-live.ts';
import type { Defined } from './define.ts';
import type { Memory } from './memory.ts';
import { AVERAGES, BLUE, closesOf, colorOf, lengthOf, ORANGE, PINK, PURPLE, TEAL, widthOf } from './parts.ts';
import { exponential, wilder } from './running.ts';
import { beginningAt } from './stages.ts';
import { averageFrom, weightedAverage } from './windows.ts';

type Inputs = {
  readonly length: ReturnType<typeof lengthOf<'Length'>>;
  readonly color: ReturnType<typeof colorOf<'Color'>>;
  readonly width: ReturnType<typeof widthOf<'Line width'>>;
};

/** An average of the closes, as a line in the main pane. */
/* @__NO_SIDE_EFFECTS__ */
function average<const Id extends string>(
  id: Id,
  about: {
    readonly name: string;
    readonly description: string;
    readonly keywords: readonly string[];
    readonly color: string;
    readonly length?: number;
  },
  warmup: (length: number) => number,
  calculate: (closes: readonly number[], length: number, memory: Memory) => number[],
  reachOf?: (length: number) => Reach,
): Defined<Id, Inputs> {
  return defineLive<Id, Inputs>(
    {
      id,
      name: about.name,
      description: about.description,
      keywords: about.keywords,
      group: AVERAGES,
      inputs: {
        length: lengthOf('Length', about.length ?? 20),
        color: colorOf('Color', about.color),
        width: widthOf('Line width'),
      },
      warmup: ({ length }) => warmup(length),
      pane: 'main',
      plots: { value: { type: 'line', color: 'color', width: 'width' } },
      calculate: (bars, { length }, _, memory) => ({ value: calculate(closesOf(bars), length, memory) }),
    },
    reachOf && (({ length }) => reachOf(length)),
  );
}

/** Hull rounds both of them down. */
const halfOf = (length: number) => Math.max(1, Math.floor(length / 2));
const rootOf = (length: number) => Math.floor(Math.sqrt(length));

/** The EMA of the EMA, and of that again. */
export function repeated(
  memory: Memory,
  closes: readonly number[],
  length: number,
): readonly [number[], number[], number[]] {
  const average = (values: readonly number[]) => exponential(memory, values, length);
  const once = average(closes);
  const twice = beginningAt(memory, length - 1, once, average);
  return [once, twice, beginningAt(memory, 2 * (length - 1), twice, average)];
}

/** An average in which each close counts once more than the one before it. */
export const wma = /* @__PURE__ */ average(
  'wma',
  { name: 'WMA', description: 'Weighted moving average', keywords: ['linear weighted MA', 'LWMA'], color: TEAL },
  (length) => length - 1,
  weightedAverage,
  (length) => ({ before: length - 1 }),
);

/** Hull's average: a WMA of the root of the length over twice the WMA of half the length less that of the whole one. */
export const hma = /* @__PURE__ */ average(
  'hma',
  { name: 'HMA', description: 'Hull moving average', keywords: ['Hull MA'], color: PINK },
  (length) => length + rootOf(length) - 2,
  (closes, length) => {
    const whole = weightedAverage(closes, length);
    const ahead = weightedAverage(closes, halfOf(length)).map((half, i) => 2 * half - whole[i]!);
    return averageFrom(length - 1, ahead, (values) => weightedAverage(values, rootOf(length)));
  },
  (length) => ({ before: length + rootOf(length) - 2 }),
);

/** Mulloy's double EMA: what the EMA of the EMA lags behind the EMA is added to it. */
export const dema = /* @__PURE__ */ average(
  'dema',
  { name: 'DEMA', description: 'Double exponential moving average', keywords: ['double EMA'], color: ORANGE },
  (length) => 10 * length,
  (closes, length, memory) => {
    const [once, twice] = repeated(memory, closes, length);
    // Written with differences, so that a price that does not move gives exactly that price.
    return once.map((value, i) => value + (value - twice[i]!));
  },
);

/** Mulloy's triple EMA. */
export const tema = /* @__PURE__ */ average(
  'tema',
  { name: 'TEMA', description: 'Triple exponential moving average', keywords: ['triple EMA'], color: PURPLE },
  (length) => 12 * length,
  (closes, length, memory) => {
    const [once, twice, thrice] = repeated(memory, closes, length);
    return once.map((value, i) => 3 * (value - twice[i]!) + thrice[i]!);
  },
);

/** Wilder's average: the mean of the first closes, and then each new one counts 1 / length. */
export const smma = /* @__PURE__ */ average(
  'smma',
  { name: 'SMMA', description: 'Smoothed moving average', keywords: ['RMA', 'Wilder average'], color: BLUE, length: 7 },
  (length) => 12 * length,
  (closes, length, memory) => wilder(memory, closes, length),
);

/** Where the straight line of least squares through the last closes ends. */
export const lsma = /* @__PURE__ */ average(
  'lsma',
  {
    name: 'LSMA',
    description: 'Least squares moving average',
    keywords: ['linear regression curve', 'time series forecast'],
    color: TEAL,
    length: 25,
  },
  (length) => length - 1,
  (closes, length) => {
    const mean = simpleAverage(closes, length);
    // The line ends as far above the WMA twice as the WMA is above the mean.
    return weightedAverage(closes, length).map((weighted, i) => weighted + 2 * (weighted - mean[i]!));
  },
  (length) => ({ before: length - 1, block: length }),
);
