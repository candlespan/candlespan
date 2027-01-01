import { COLOR, defineDrawing, EXTEND, numbersIn, STYLE, WIDTH, type Px } from './define.ts';

/** The height at this x of the line through two points that do not stand one above the other. */
const onLine = (a: Px, b: Px, x: number): number => a[1] + ((x - a[0]) / (b[0] - a[0])) * (b[1] - a[1]);

/** How far a line in the same direction through `c` is from the one through `a` and `b`: down, or to the side of an upright one. */
const besideOf = (a: Px, b: Px, c: Px): Px => (a[0] === b[0] ? [c[0] - a[0], 0] : [0, c[1] - onLine(a, b, c[0])]);

/** A line between the first two points, and one beside it through the third, always in the same direction. */
export const channel = /* @__PURE__ */ defineDrawing({
  id: 'channel',
  name: 'Channel',
  group: 'Lines',
  icon: 'M5 13L15 3M9 21L19 11M3 15a2 2 0 1 0 4 0 2 2 0 1 0-4 0M13 5a2 2 0 1 0 4 0 2 2 0 1 0-4 0M12 16a2 2 0 1 0 4 0 2 2 0 1 0-4 0',
  points: 3,
  inputs: { color: COLOR, width: WIDTH, style: STYLE, extend: EXTEND },
  shapes({ points: [a, b, c], inputs: { color, width: thick, style, extend: wanted }, width }) {
    const isUpright = a[0] === b[0];
    const extend = isUpright || wanted === 'none' ? undefined : wanted;
    const at = (x: number): Px => [x, onLine(a, b, x)];
    const beside = besideOf(a, b, c);
    const moved = ([x, y]: Px): Px => [x + beside[0], y + beside[1]];
    const [left, right] = a[0] <= b[0] ? [a, b] : [b, a];
    const from = extend === 'both' ? at(Math.min(0, left[0])) : left;
    const to = extend ? at(Math.max(width, right[0])) : right;
    const look = { extend, color, width: thick, dashed: style === 'dashed' };
    return [
      { fill: [from, to, moved(to), moved(from)], color, opacity: 0.1, outline: false },
      { line: [a, b], ...look },
      { line: [moved(a), moved(b)], ...look },
    ];
  },
});

/** Lines beside the one between the first two points. The third point says how far 1 is. */
export const fibonacciChannel = /* @__PURE__ */ defineDrawing({
  id: 'fibonacci-channel',
  name: 'Fibonacci channel',
  group: 'Fibonacci',
  icon: 'M3 12L12 3M3 16L16 3M3 21L21 3M9 21L21 9',
  points: 3,
  inputs: {
    color: COLOR,
    extend: EXTEND,
    levels: { type: 'numbers', label: 'Levels', default: '0 0.236 0.382 0.5 0.618 0.786 1 1.618' },
  },
  shapes({ points: [a, b, c], inputs: { color, extend: wanted, levels }, number }) {
    const isUpright = a[0] === b[0];
    const extend = isUpright || wanted === 'none' ? undefined : wanted;
    const [dx, dy] = besideOf(a, b, c);
    // The third point is not set yet: all of them would be one line. On the line it is only nearly nothing, as with all fractions.
    if (Math.hypot(dx, dy) < 0.01) {
      return [{ line: [a, b], extend, color }];
    }
    // Not for lines that have left the picture at the left. At the right the labels go along.
    const isSeen = extend !== undefined || isUpright || Math.max(a[0], b[0]) >= 0;
    // Behind the end of a steep line the height of its label would be far away.
    const [low, high] = [Math.min(a[0], b[0]), Math.max(a[0], b[0])];
    const left = extend === 'both' ? 4 : Math.max(4, extend ? low + 4 : Math.min(low + 4, high));
    return numbersIn(levels)!.flatMap((level) => {
      const moved = ([x, y]: Px): Px => [x + level * dx, y + level * dy];
      const [from, to] = [moved(a), moved(b)];
      const at: Px = isUpright ? [from[0] + 4, Math.min(a[1], b[1])] : [left, onLine(from, to, left) - 9];
      return [
        { line: [from, to], extend, color } as const,
        ...(isSeen ? [{ text: number(level), at, color } as const] : []),
      ];
    });
  },
});
