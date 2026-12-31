import { COLOR, defineDrawing, STYLE, WIDTH, type Px } from './define.ts';

/** A line from the first point through the middle between the other two, and one beside it through each of these. */
export const pitchfork = /* @__PURE__ */ defineDrawing({
  id: 'pitchfork',
  name: 'Pitchfork',
  group: 'Fibonacci',
  icon: 'M3 21L21 3M5 11l8 8M5 11l7-7M13 19l7-7',
  points: 3,
  endless: true,
  inputs: { color: COLOR, width: WIDTH, style: STYLE },
  shapes({ points: [start, one, other], inputs: { color, width, style }, height }) {
    const look = { color, width, dashed: style === 'dashed' };
    // The middle on the screen, as the lines are straight there.
    const [dx, dy] = [(one[0] + other[0]) / 2 - start[0], (one[1] + other[1]) / 2 - start[1]];
    // Only a line with a slope is extended, so one that is upright goes to the edge by itself.
    const endOf = ([x, y]: Px): Px =>
      dx !== 0 ? [x + dx, y + dy] : [x, dy > 0 ? Math.max(height, y) : Math.min(0, y)];
    const extend = dx > 0 ? 'right' : dx < 0 ? 'left' : undefined;
    const prongs = dx === 0 && dy === 0 ? [] : [start, one, other];
    return [
      { line: [one, other], ...look },
      ...prongs.map((from) => ({ line: [from, endOf(from)], extend, ...look }) as const),
    ];
  },
});
