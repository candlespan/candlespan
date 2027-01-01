import { COLOR, defineDrawing, STYLE, WIDTH, type LineShape, type Px } from './define.ts';

const inputs = { color: COLOR, width: WIDTH, style: STYLE } as const;

interface Line {
  readonly points: readonly Px[];
  readonly inputs: { readonly color: string; readonly width: number; readonly style: 'solid' | 'dashed' };
}
const shapes = ({ points, inputs: { color, width, style } }: Line): readonly LineShape[] =>
  points.slice(1).map((point, i) => ({ line: [points[i]!, point], color, width, dashed: style === 'dashed' }));

/** From point to point, as many as the trader sets. */
export const path = /* @__PURE__ */ defineDrawing({
  id: 'path',
  name: 'Path',
  group: 'Shapes',
  icon: 'M5.2 15.8L9 9.5l6 4.5 4-6.7M2 17.5a2 2 0 1 0 4 0 2 2 0 1 0-4 0M18 5.5a2 2 0 1 0 4 0 2 2 0 1 0-4 0',
  points: 2,
  maxPoints: 100,
  inputs,
  shapes,
});

/** A line by hand, in one drag. */
export const brush = /* @__PURE__ */ defineDrawing({
  id: 'brush',
  name: 'Brush',
  group: 'Shapes',
  icon: 'M20.5 3.5c-4 1.5-8 5-10.5 8.5l2.5 2.5c3.5-2.5 6.5-7 8-11M8.5 13.5c-2 0-3.5 1.5-3.5 3.5 0 1.5-1 2.5-2 3 3.5 1 8 .5 8-3.5 0-1.5-1-3-2.5-3',
  points: 2,
  maxPoints: 200,
  freehand: true,
  inputs,
  shapes,
});
