import { COLOR, defineDrawing, EXTEND, numbersIn, STYLE, WIDTH, type Px, type Shape, type ToDraw } from './define.ts';

const INPUTS = {
  color: COLOR,
  width: WIDTH,
  style: STYLE,
  extend: { ...EXTEND, options: ['none', 'right'] },
  // Not an integer: 1.5 and 2.5 are common too.
  deviations: { type: 'numbers', label: 'Standard deviations', default: '2', max: 1 },
} as const;

type Drawing = ToDraw<typeof INPUTS, 2>;

interface Line {
  /** Its price so many bars after the first one. */
  at(place: number): number;
  /** The standard deviation of the closes from it. */
  readonly deviation: number;
}

/** The straight line of least squares through the closes of these bars. Null with fewer than two, for example in the future. */
function lineThrough(barAt: Drawing['barAt'], from: number, to: number): Line | null {
  const closes: number[] = [];
  for (let i = from; i <= to; i++) {
    const bar = barAt(i);
    // Nothing comes after it, and the end can be a million bars away.
    if (!bar) {
      break;
    }
    closes.push(bar.close);
  }
  const [first = 0, { length }] = [closes[0], closes];
  if (length < 2) {
    return null;
  }
  const middle = (length - 1) / 2;
  // Counted from the first close: next to a large price the sums would lose what is small.
  const level = closes.reduce((sum, close) => sum + (close - first), 0) / length;
  const slope =
    closes.reduce((sum, close, i) => sum + (i - middle) * (close - first), 0) / ((length ** 3 - length) / 12);
  const above = (place: number) => level + slope * (place - middle);
  const squares = closes.reduce((sum, close, i) => sum + (close - first - above(i)) ** 2, 0);
  return { at: (place) => first + above(place), deviation: Math.sqrt(squares / length) };
}

/** By `barAt`, which is another one after each price: a frame asks twice, and a moved chart has the same line. */
const lines = /* @__PURE__ */ new WeakMap<Drawing['barAt'], Map<string, Line | null>>();

function regressionOf({ points: [a, b], bars: [one, other], barAt }: Drawing) {
  const [from, to] = [Math.min(one!, other!), Math.max(one!, other!)];
  const known = lines.get(barAt) ?? new Map<string, Line | null>();
  lines.set(barAt, known);
  const key = `${from} ${to}`;
  const line = known.has(key) ? known.get(key)! : lineThrough(barAt, from, to);
  known.set(key, line);
  return line && { ...line, end: to - from, left: Math.min(a[0], b[0]), step: Math.abs(b[0] - a[0]) / (to - from) };
}

type Part = readonly [from: number, to: number];

/** Halves of halves, until each part is straight. */
const partsOf = (
  from: number,
  to: number,
  isStraight: (from: number, to: number) => boolean,
  cuts = 7,
): readonly Part[] => {
  if (!cuts || isStraight(from, to)) {
    return [[from, to]];
  }
  const middle = (from + to) / 2;
  return [...partsOf(from, middle, isStraight, cuts - 1), ...partsOf(middle, to, isStraight, cuts - 1)];
};

/** The line of least squares through the closes from one bar to another, and one on both sides of it. It follows its bars. */
export const regressionChannel = /* @__PURE__ */ defineDrawing({
  id: 'regression-channel',
  name: 'Regression channel',
  group: 'Lines',
  icon: 'M3 14L17 3M7 21L21 10M7.5 15.6l2.4-1.9M12 12l2.4-1.9M3.5 17.5a2 2 0 1 0 4 0 2 2 0 1 0-4 0M16.5 8a2 2 0 1 0 4 0 2 2 0 1 0-4 0',
  points: 2,
  price: 'none',
  inputs: INPUTS,
  pointsAt(drawing): readonly [Px, Px] {
    const found = regressionOf(drawing);
    if (!found) {
      return drawing.points;
    }
    const { at, end, left, step } = found;
    const [first, last] = [0, end].map((place): Px => [left + place * step, drawing.y(at(place))]) as [Px, Px];
    return drawing.bars[0]! <= drawing.bars[1]! ? [first, last] : [last, first];
  },
  shapes(drawing): readonly Shape[] {
    const {
      points,
      inputs: { color, width: thick, style, extend, deviations },
      width,
      height,
      y,
    } = drawing;
    const look = { color, width: thick, dashed: style === 'dashed' };
    const found = regressionOf(drawing);
    // Only the two bars, so that it can be seen and moved.
    if (!found) {
      return points.map(([x]) => ({
        line: [
          [x, 0],
          [x, height],
        ],
        ...look,
      }));
    }
    const { at, deviation, step, left } = found;
    const away = numbersIn(deviations)![0]! * deviation;
    const right = (width - left) / step;
    const end = extend === 'right' ? Math.max(found.end, right) : found.end;
    const sides = [0, away, -away];
    const heightOf = (place: number, side: number) => y(at(place) + side);
    // Far out of the pane all is the same. A price that a logarithm has no place for is below it.
    const nearPane = (place: number, side: number) => {
      const top = heightOf(place, side);
      return Number.isFinite(top) ? Math.max(-height, Math.min(2 * height, top)) : 2 * height;
    };
    const isStraight = (top: typeof heightOf) => (from: number, to: number) =>
      sides.every((side) => Math.abs(top((from + to) / 2, side) - (top(from, side) + top(to, side)) / 2) < 0.5);
    const isPlain = isStraight(heightOf)(0, end);
    // A line that is straight in prices is bent on a logarithm. Only what can be seen of it is cut.
    const [start, stop] = isPlain ? [0, end] : [Math.max(0, -left / step), Math.min(end, right)];
    if (start >= stop) {
      return [];
    }
    const top = isPlain ? heightOf : nearPane;
    const eighth = (stop - start) / 8;
    const parts = isPlain
      ? [[start, stop] as const]
      : Array.from({ length: 8 }, (_, i) =>
          partsOf(start + i * eighth, start + (i + 1) * eighth, isStraight(nearPane)),
        ).flat();
    const px = (place: number, side: number): Px => [left + place * step, top(place, side)];
    return parts.flatMap(([from, to]): Shape[] => [
      { fill: [px(from, away), px(to, away), px(to, -away), px(from, -away)], color, opacity: 0.1, outline: false },
      ...sides.map((side) => ({ line: [px(from, side), px(to, side)] as const, ...look })),
    ]);
  },
});
