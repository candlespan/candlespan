import { COLOR, defineDrawing, STYLE, TEXT, WIDTH } from './define.ts';

/** A horizontal line that begins at a bar. */
export const horizontalRay = /* @__PURE__ */ defineDrawing({
  id: 'horizontal-ray',
  name: 'Horizontal ray',
  group: 'Lines',
  icon: 'M7 12h14M17 8l4 4-4 4M3 12a2 2 0 1 0 4 0 2 2 0 1 0-4 0',
  points: 1,
  inputs: { text: TEXT, color: COLOR, width: WIDTH, style: STYLE },
  shapes: ({ points: [[x, y]], prices: [price], inputs: { color, width, style, text }, width: right, format }) => [
    {
      line: [
        [x, y],
        [x + 1, y],
      ],
      extend: 'right',
      color,
      width,
      dashed: style === 'dashed',
    },
    // Not for one that begins right of the picture.
    ...(x < right
      ? [
          {
            text: `${text} ${format(price)}`.trim(),
            at: [right - 6, y - 10 - width / 2],
            align: 'right',
            color,
          } as const,
        ]
      : []),
  ],
});
