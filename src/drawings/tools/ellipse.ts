import { COLOR, defineDrawing, type Px, type Shape } from './define.ts';

/** Half of the lines around it: no line is farther than a quarter of a pixel from the curve, unless it is much larger than the pane. */
const halfOf = (radius: number) => Math.min(128, Math.max(8, Math.ceil((Math.PI * Math.sqrt(2 * radius)) / 2)));

/** In the box between two corners. */
export const ellipse = /* @__PURE__ */ defineDrawing({
  id: 'ellipse',
  name: 'Ellipse',
  group: 'Shapes',
  icon: 'M12 5.5c5 0 9 2.9 9 6.5s-4 6.5-9 6.5-9-2.9-9-6.5 4-6.5 9-6.5z',
  points: 2,
  // Without its first bar its form would be another one.
  time: 'slope',
  handles: [
    [0, 0],
    [1, 1],
    [0, 1],
    [1, 0],
  ],
  inputs: { color: COLOR },
  shapes({ points: [[x0, y0], [x1, y1]], inputs: { color } }) {
    const [middle, top, wide, high] = [(x0 + x1) / 2, (y0 + y1) / 2, Math.abs(x1 - x0) / 2, Math.abs(y1 - y0) / 2];
    const count = halfOf(Math.max(wide, high));
    // From left to right: how far from the middle, and how high there.
    const places = Array.from({ length: count + 1 }, (_, i) => {
      const angle = (Math.PI * i) / count;
      return [middle - wide * Math.cos(angle), high * Math.sin(angle)] as const;
    });
    const upper = places.map(([x, away]): Px => [x, top - away]);
    const lower = places.map(([x, away]): Px => [x, top + away]);
    // The two ends are in both.
    const around = [...upper, ...lower.slice(1, -1).reverse()];
    return [
      // Strips, because a fill has at most four corners.
      ...upper.slice(1).map((corner, i): Shape => ({
        fill: [upper[i]!, corner, lower[i + 1]!, lower[i]!],
        color,
        outline: false,
      })),
      ...around.map((start, i): Shape => ({ line: [start, around[(i + 1) % around.length]!], color })),
    ];
  },
});
