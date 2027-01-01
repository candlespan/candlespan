import { COLOR, defineDrawing, EXTEND, TEXT, type LineShape } from './define.ts';

/** Beyond the picture, where nobody sees an edge. */
const OUT = 10;

/** Also a zone: it can go on to the sides, and have words and a line in the middle of its prices. */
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
  inputs: {
    text: TEXT,
    color: COLOR,
    extend: EXTEND,
    middle: {
      type: 'choice',
      label: 'Middle line',
      options: ['none', 'solid', 'dashed'],
      labels: { none: 'None', solid: 'Solid', dashed: 'Dashed' },
      icons: {
        none: 'M4 6h16v12H4z',
        solid: 'M4 6h16v12H4zM4 12h16',
        dashed: 'M4 6h16v12H4zM4 12h3M10.5 12h3M17 12h3',
      },
      default: 'none',
    },
  },
  shapes({ points: [[x0, y0], [x1, y1]], prices, inputs: { text, color, extend, middle }, width, y }) {
    const left = extend === 'both' ? -OUT : Math.min(x0, x1);
    const right = extend === 'none' ? Math.max(x0, x1) : Math.max(x0, x1, width + OUT);
    const center = y((prices[0] + prices[1]) / 2);
    const line: LineShape = {
      line: [
        [left, center],
        [right, center],
      ],
      color,
      dashed: middle === 'dashed',
    };
    return [
      {
        fill: [
          [left, y0],
          [right, y0],
          [right, y1],
          [left, y1],
        ],
        color,
      },
      ...(middle === 'none' ? [] : [line]),
      // At the edge of the picture while its start is out of it, and gone with the rectangle.
      ...(text && right > 0 ? [{ text, at: [Math.max(0, left) + 6, Math.min(y0, y1) + 12], color } as const] : []),
    ];
  },
});
