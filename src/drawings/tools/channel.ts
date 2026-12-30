import { COLOR, defineDrawing, EXTEND, STYLE, WIDTH, type Px } from './define.ts';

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
    const at = (x: number): Px => [x, a[1] + ((x - a[0]) / (b[0] - a[0])) * (b[1] - a[1])];
    const beside: Px = isUpright ? [c[0] - a[0], 0] : [0, c[1] - at(c[0])[1]];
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
