import { COLOR, defineDrawing, numbersIn, STYLE, WIDTH, type LineShape } from './define.ts';

/** Lines nearer than this would be a wall, in CSS pixels. */
const NEAR = 4;

const upright = (x: number, height: number): LineShape['line'] => [
  [x, 0],
  [x, height],
];

/** Vertical lines at the numbers of Fibonacci, counted from the first point. The second one says how far 1 is. */
export const fibonacciTimeZones = /* @__PURE__ */ defineDrawing({
  id: 'fibonacci-time-zones',
  name: 'Fibonacci time zones',
  group: 'Fibonacci',
  icon: 'M3 4v16M6 4v16M9 4v16M14 4v16M21 4v16',
  points: 2,
  price: 'none',
  endless: true,
  inputs: { color: COLOR, levels: { type: 'numbers', label: 'Levels', default: '0 1 2 3 5 8 13 21 34 55 89 144' } },
  shapes({ points: [[start], [end]], inputs: { color, levels }, height }) {
    // Until there is a second point all of them stand at the first one.
    const shown = start === end ? [0] : numbersIn(levels)!;
    return shown.flatMap((level) => {
      const x = start + level * (end - start);
      return [
        { line: upright(x, height), color },
        { text: String(level), at: [x + 4, height - 12], color },
      ] as const;
    });
  },
});

/** Vertical lines that are always as far apart as the two points, from the first one on. */
export const cyclicLines = /* @__PURE__ */ defineDrawing({
  id: 'cyclic-lines',
  name: 'Cyclic lines',
  group: 'Lines',
  icon: 'M4 4v16M9.3 4v16M14.7 4v16M20 4v16',
  points: 2,
  price: 'none',
  endless: true,
  inputs: { color: COLOR, width: WIDTH, style: STYLE },
  shapes({ points: [[start], [end]], inputs: { color, width, style }, width: right, height }) {
    const apart = end - start;
    const look = { color, width, dashed: style === 'dashed' };
    if (!apart) {
      return [{ line: upright(start, height), ...look }];
    }
    // On a chart that shows years only every second, fourth or eighth one.
    const every = 2 ** Math.max(0, Math.ceil(Math.log2(NEAR / Math.abs(apart))));
    const step = every * apart;
    const [one, other] = [-start / step, (right - start) / step];
    const first = Math.max(0, Math.ceil(Math.min(one, other)));
    const count = Math.max(0, Math.floor(Math.max(one, other)) - first + 1);
    return Array.from({ length: count }, (_, i) => ({ line: upright(start + (first + i) * step, height), ...look }));
  },
});
