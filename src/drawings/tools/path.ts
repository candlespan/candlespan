import { COLOR, defineDrawing, STYLE, WIDTH } from './define.ts';

/** From point to point, as many as the trader sets. */
export const path = /* @__PURE__ */ defineDrawing({
  id: 'path',
  name: 'Path',
  group: 'Shapes',
  icon: 'M5.2 15.8L9 9.5l6 4.5 4-6.7M2 17.5a2 2 0 1 0 4 0 2 2 0 1 0-4 0M18 5.5a2 2 0 1 0 4 0 2 2 0 1 0-4 0',
  points: 2,
  maxPoints: 100,
  inputs: { color: COLOR, width: WIDTH, style: STYLE },
  shapes: ({ points, inputs: { color, width, style } }) =>
    points.slice(1).map((point, i) => ({ line: [points[i]!, point], color, width, dashed: style === 'dashed' })),
});
