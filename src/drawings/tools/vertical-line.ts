import { COLOR, defineDrawing, STYLE, TEXT, WIDTH } from './define.ts';

/** One moment, at every price. */
export const verticalLine = /* @__PURE__ */ defineDrawing({
  id: 'vertical-line',
  name: 'Vertical line',
  group: 'Lines',
  icon: 'M12 3v7M12 14v7M10 12a2 2 0 1 0 4 0 2 2 0 1 0-4 0',
  key: 'KeyV',
  points: 1,
  price: 'none',
  inputs: { text: TEXT, color: COLOR, width: WIDTH, style: STYLE },
  shapes: ({ points: [[x]], inputs: { color, width, style, text }, height }) => [
    {
      line: [
        [x, 0],
        [x, height],
      ],
      color,
      width,
      dashed: style === 'dashed',
    },
    // At the bottom: the prices and the buttons of the chart are at the top.
    ...(text ? [{ text, at: [x + 6 + width / 2, height - 12], color } as const] : []),
  ],
});
