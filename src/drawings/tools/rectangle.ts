import { COLOR, defineDrawing } from './define.ts';

export const rectangle = /* @__PURE__ */ defineDrawing({
  id: 'rectangle',
  name: 'Rectangle',
  group: 'Shapes',
  icon: 'M7 6h12v10M17 18H5V8M3 6a2 2 0 1 0 4 0 2 2 0 1 0-4 0M17 18a2 2 0 1 0 4 0 2 2 0 1 0-4 0',
  key: 'Shift+KeyR',
  points: 2,
  time: 'ends',
  handles: [
    [0, 0],
    [1, 1],
    [0, 1],
    [1, 0],
  ],
  inputs: { color: COLOR },
  shapes: ({ points: [[x0, y0], [x1, y1]], inputs: { color } }) => [
    {
      fill: [
        [x0, y0],
        [x1, y0],
        [x1, y1],
        [x0, y1],
      ],
      color,
    },
  ],
});
