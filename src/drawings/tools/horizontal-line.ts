import { COLOR, defineDrawing, STYLE, TEXT, WIDTH } from './define.ts';

export const horizontalLine = /* @__PURE__ */ defineDrawing({
  id: 'horizontal-line',
  name: 'Horizontal line',
  group: 'Lines',
  icon: 'M3 12h7M14 12h7M10 12a2 2 0 1 0 4 0 2 2 0 1 0-4 0',
  key: 'KeyH',
  points: 1,
  time: 'none',
  inputs: { text: TEXT, color: COLOR, width: WIDTH, style: STYLE },
  shapes: ({ points: [[, y]], prices: [price], inputs: { color, width, style, text }, width: right, format }) => [
    {
      line: [
        [0, y],
        [right, y],
      ],
      color,
      width,
      dashed: style === 'dashed',
    },
    { text: `${text} ${format(price)}`.trim(), at: [right - 6, y - 10 - width / 2], align: 'right', color },
  ],
});
