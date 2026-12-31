import { COLOR, defineDrawing, STYLE, WIDTH, type Px } from './define.ts';

/** A bent line between the first two points. The third one is its middle. */
export const curve = /* @__PURE__ */ defineDrawing({
  id: 'curve',
  name: 'Curve',
  group: 'Shapes',
  icon: 'M5.5 17C8 6 16 6 18.5 17M2.5 19a2 2 0 1 0 4 0 2 2 0 1 0-4 0M17.5 19a2 2 0 1 0 4 0 2 2 0 1 0-4 0',
  points: 3,
  inputs: { color: COLOR, width: WIDTH, style: STYLE },
  shapes({ points: [a, b, c], inputs: { color, width, style } }) {
    const look = { color, width, dashed: style === 'dashed' };
    // How far its middle is from that of a straight line. While the third point is not set it stands at the second one.
    const isSet = c[0] !== b[0] || c[1] !== b[1];
    const [dx, dy] = isSet ? [c[0] - (a[0] + b[0]) / 2, c[1] - (a[1] + b[1]) / 2] : [0, 0];
    // So many parts that none is farther than a sixteenth of a pixel from the curve, unless it is much larger than the pane.
    const count = Math.min(128, Math.max(1, 2 * Math.ceil(2 * Math.sqrt(Math.hypot(dx, dy)))));
    const at = (i: number): Px => {
      const t = i / count;
      const bend = 4 * t * (1 - t);
      return [a[0] + t * (b[0] - a[0]) + bend * dx, a[1] + t * (b[1] - a[1]) + bend * dy];
    };
    return Array.from({ length: count }, (_, i) => ({ line: [at(i), at(i + 1)] as const, ...look }));
  },
});
