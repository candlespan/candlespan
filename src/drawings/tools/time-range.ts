import { COLOR, defineDrawing, TEXT } from './define.ts';

/** All prices between two moments, as of a session or of the hours around some news. */
export const timeRange = /* @__PURE__ */ defineDrawing({
  id: 'time-range',
  name: 'Time range',
  group: 'Shapes',
  icon: 'M7 3v18M17 3v18M10 12h4M5 12a2 2 0 1 0 4 0 2 2 0 1 0-4 0M15 12a2 2 0 1 0 4 0 2 2 0 1 0-4 0',
  points: 2,
  time: 'ends',
  price: 'none',
  inputs: { text: TEXT, color: COLOR },
  shapes({ points: [[x0], [x1]], inputs: { text, color }, height }) {
    // Its upper and its lower edge are out of the picture.
    const [top, bottom] = [-10, height + 10];
    return [
      {
        fill: [
          [x0, top],
          [x1, top],
          [x1, bottom],
          [x0, bottom],
        ],
        color,
      },
      // At the bottom, as at a vertical line.
      ...(text && Math.max(x0, x1) > 0
        ? [{ text, at: [Math.max(0, Math.min(x0, x1)) + 6, height - 12], color } as const]
        : []),
    ];
  },
});
