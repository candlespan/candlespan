import { COLOR, defineDrawing, type Px } from './define.ts';

/**
 * Half of its corners: no line between two of them is farther than a sixteenth of a pixel from the curve, unless it is much larger
 * than the pane. With a quarter of a pixel the corners can be seen on a dense screen. Even, for one at the very top.
 */
const halfOf = (radius: number) => 2 * Math.min(64, Math.max(4, Math.ceil((Math.PI * Math.sqrt(2 * radius)) / 2)));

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
    const half = halfOf(Math.max(wide, high));
    // From the left end over the top. Below it goes backwards, so that each corner has exactly the x of the one above it.
    const corner = (i: number): Px => {
      const angle = (Math.PI * (i > half ? i - 2 * half : i)) / half;
      return [middle - wide * Math.cos(angle), top - high * Math.sin(angle)];
    };
    const others = Array.from({ length: 2 * half - 3 }, (_, i) => corner(i + 3));
    return [{ fill: [corner(0), corner(1), corner(2), ...others], color }];
  },
});
