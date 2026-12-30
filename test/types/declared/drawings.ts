import { defineDrawing, drawings, trendLine } from '../../../src/drawings.ts';

export const ray = defineDrawing({
  id: 'ray',
  name: 'Ray',
  points: 2,
  inputs: { color: { type: 'color', label: 'Color', default: '#ff0000' } },
  shapes: ({ points, inputs: { color } }) => [{ line: points, extend: 'right', color }],
});
export const lines = drawings({ available: [trendLine, ray] });
