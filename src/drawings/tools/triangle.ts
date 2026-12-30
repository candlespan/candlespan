import { COLOR, defineDrawing } from './define.ts';

export const triangle = /* @__PURE__ */ defineDrawing({
  id: 'triangle',
  name: 'Triangle',
  group: 'Shapes',
  icon: 'M12 5l8 14H4z',
  points: 3,
  inputs: { color: COLOR },
  shapes: ({ points, inputs: { color } }) => [{ fill: points, color }],
});
