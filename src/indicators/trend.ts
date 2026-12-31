import type { Bar } from '../types.ts';
import { defineLive } from './define-live.ts';
import { colorOf, lengthOf, ORANGE, PINK, PURPLE, TEAL, text, TREND, widthOf } from './parts.ts';
import { wilder } from './running.ts';
import { beginningAt, moves, ranges, windowed } from './stages.ts';

/** In percent, 0 of nothing. */
const share = (part: number, whole: number) => (whole === 0 ? 0 : (100 * part) / whole);

/** Wilder's directional movement: how much of the range went up and down, and how strong the trend is, whatever its direction. */
export const adx = /* @__PURE__ */ defineLive({
  id: 'adx',
  name: 'ADX',
  description: 'Average directional index',
  keywords: ['DMI', 'directional movement', 'DI'],
  group: TREND,
  inputs: {
    length: lengthOf('Length', 14),
    smoothing: lengthOf('ADX smoothing', 14),
    adxColor: colorOf('ADX color', PURPLE),
    plusColor: colorOf('+DI color', TEAL),
    minusColor: colorOf('-DI color', PINK),
    width: widthOf('Line width'),
  },
  warmup: ({ length, smoothing }) => 12 * (length + smoothing),
  pane: 'own',
  decimals: 1,
  plots: {
    adx: { type: 'line', color: 'adxColor', width: 'width' },
    plus: { type: 'line', color: 'plusColor', width: 'width' },
    minus: { type: 'line', color: 'minusColor', width: 'width' },
  },
  calculate(bars, { length, smoothing }, _, memory) {
    // From the second bar on: a move needs a bar before it.
    const smooth = (values: readonly number[]) =>
      beginningAt(memory, 1, values, (known) => wilder(memory, known, length));
    const up = moves(
      memory,
      bars.map(({ high }) => high),
    );
    const down = windowed(memory, bars, 1, (all) => all.map(({ low }, i) => (all[i - 1]?.low ?? NaN) - low));
    const range = smooth(ranges(memory, bars));
    const [plus, minus] = [
      [up, down],
      [down, up],
    ].map(([one, other]) =>
      // Only the larger of the two counts.
      smooth(one!.map((move, i) => (move > other![i]! && move > 0 ? move : 0))).map((moved, i) =>
        share(moved, range[i]!),
      ),
    ) as [number[], number[]];
    const strength = plus.map((each, i) => share(Math.abs(each - minus[i]!), each + minus[i]!));
    return { adx: beginningAt(memory, length, strength, (known) => wilder(memory, known, smoothing)), plus, minus };
  },
});

/** So many lengths Wilder's average needs until nothing of the bars before can be seen in it. */
const SETTLED = 12;

/** A band under a rising price or over a falling one, that never moves away from the price. It changes sides when the close breaks it. */
export const supertrend = /* @__PURE__ */ defineLive({
  id: 'supertrend',
  name: 'Supertrend',
  description: 'Stop that follows the trend',
  keywords: ['trailing stop', 'ATR stop'],
  group: TREND,
  inputs: {
    length: lengthOf('ATR length', 10),
    multiplier: { type: 'number', label: 'Multiplier', default: 3, min: 0.1, max: 50 },
    upColor: colorOf('Up color', TEAL),
    downColor: colorOf('Down color', PINK),
    width: widthOf('Line width', 2),
  },
  // And some turns, see below.
  warmup: ({ length }) => 30 * length,
  pane: 'main',
  plots: { value: { type: 'line', color: 'upColor', width: 'width' } },
  calculate(bars, { length, multiplier }, { complete }, memory) {
    const heights = wilder(memory, ranges(memory, bars), length);
    const values: number[] = [];
    const colors: ('downColor' | null)[] = [];
    // A band remembers all bars since the price has last broken it. Before that nobody knows it without the older bars.
    const own = memory.keep({
      upper: Infinity,
      lower: -Infinity,
      isUp: true,
      upperIsKnown: complete,
      lowerIsKnown: complete,
      count: 0,
      before: NaN,
    });
    bars.forEach(({ high, low, close }, i) => {
      const middle = (high + low) / 2;
      const distance = multiplier * heights[i]!;
      const before = own.count ? own.before : close;
      const isSettled = own.count++ > SETTLED * length;
      own.before = close;
      if (Number.isNaN(distance)) {
        return void (values.push(NaN), colors.push(null));
      }
      own.upperIsKnown ||= isSettled && before > own.upper;
      own.lowerIsKnown ||= isSettled && before < own.lower;
      own.upper = before > own.upper ? middle + distance : Math.min(own.upper, middle + distance);
      own.lower = before < own.lower ? middle - distance : Math.max(own.lower, middle - distance);
      if (own.isUp ? close < own.lower : close > own.upper) {
        own.isUp = !own.isUp;
      }
      values.push(own.upperIsKnown && own.lowerIsKnown ? (own.isUp ? own.lower : own.upper) : NaN);
      colors.push(own.isUp ? null : 'downColor');
    });
    return { value: { values, colors } };
  },
});

/** What the next bar needs to know. */
interface Stop {
  readonly isUp: boolean;
  readonly stop: number;
  readonly extreme: number;
  readonly factor: number;
}

const isSame = (one: Stop, other: Stop) =>
  (['isUp', 'stop', 'extreme', 'factor'] as const).every((name) => Object.is(one[name], other[name]));

/** Wilder's stop and reverse from the second of these bars on. */
function stops(
  bars: readonly Bar[],
  start: Stop,
  step: number,
  most: number,
): { readonly values: number[]; readonly next: Stop } {
  const values: number[] = [];
  let { isUp, stop, extreme, factor } = start;
  for (let i = 1; i < bars.length; i++) {
    const { high, low } = bars[i]!;
    const before = bars[i - 1]!;
    // Never inside of the last two bars.
    const outside = (value: number) => (isUp ? Math.min(value, low, before.low) : Math.max(value, high, before.high));
    if (isUp ? low <= stop : high >= stop) {
      isUp = !isUp;
      stop = outside(extreme);
      extreme = isUp ? high : low;
      factor = step;
    } else if (isUp ? high > extreme : low < extreme) {
      extreme = isUp ? high : low;
      factor = Math.min(factor + step, most);
    }
    values.push(stop);
    stop = outside(stop + factor * (extreme - stop));
  }
  return { values, next: { isUp, stop, extreme, factor } };
}

/** Wilder's parabolic: a stop that comes closer the longer the price goes on, and changes sides when it is reached. */
export const parabolicSar = /* @__PURE__ */ defineLive({
  id: 'parabolic-sar',
  name: 'SAR',
  description: 'Parabolic stop and reverse',
  keywords: ['PSAR', 'trailing stop'],
  group: TREND,
  inputs: {
    step: { type: 'number', label: 'Step', default: 0.02, min: 0.001, max: 1 },
    most: { type: 'number', label: 'Maximum', default: 0.2, min: 0.001, max: 1 },
    color: colorOf('Color', ORANGE),
    size: widthOf('Point size', 3),
  },
  validate: ({ step, most }) => (step <= most ? null : text('The step has to be at most the maximum')),
  // The slower the stops come closer, the longer one of before the first loaded bar stays another one. Tried out with random prices.
  warmup: ({ step, most }) => Math.max(200, 1.5 / step + 6 / most),
  pane: 'main',
  plots: { value: { type: 'points', color: 'color', width: 'size' } },
  calculate(bars, { step, most }, { complete }, memory) {
    const { all, skip } = memory.window(bars, 1);
    const own = memory.keep({ ways: [] as readonly Stop[] });
    const [first, second] = all;
    // The first bar has no stop.
    const none = skip ? [] : bars.slice(0, 1).map(() => NaN);
    if (first && second && !own.ways.length) {
      const { high, low } = first;
      const startOf = (isUp: boolean): Stop => ({
        isUp,
        stop: isUp ? low : high,
        extreme: isUp ? high : low,
        factor: step,
      });
      const isUp = second.close >= first.close;
      // Which way it went before the first loaded bar nobody knows.
      own.ways = complete ? [startOf(isUp)] : [startOf(isUp), startOf(!isUp)];
    }
    const [one, other] = own.ways.map((way) => stops(all, way, step, most));
    if (one) {
      own.ways = other && !isSame(one.next, other.next) ? [one.next, other.next] : [one.next];
    }
    // Until both go on alike, a later bar can part them again, and then none of the stops before it is certain.
    memory.isOpen = !complete && own.ways.length !== 1;
    const { values = [] } = one ?? {};
    // Once both ways have come to the same stops, neither matters.
    let same = other ? values.length : 0;
    while (same > 0 && values[same - 1] === other!.values[same - 1]) {
      same--;
    }
    return { value: [...none, ...values.map((each, i) => (i < same ? NaN : each))] };
  },
});
