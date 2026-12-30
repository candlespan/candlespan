import { COLOR, defineDrawing } from './define.ts';

/** From one place to another: how far the price has gone, and in how many bars. */
export const measure = /* @__PURE__ */ defineDrawing({
  id: 'measure',
  name: 'Measure',
  group: 'Positions and measure',
  icon: 'M3 16L16 3l5 5L8 21zM7 12l2 2M10 9l3 3M13 6l2 2',
  points: 2,
  handles: [
    [0, 0],
    [1, 1],
    [0, 1],
    [1, 0],
  ],
  inputs: { color: COLOR },
  shapes({
    points: [[x0, y0], [x1, y1]],
    prices: [from, to],
    bars: [first, last],
    inputs: { color },
    format,
    text,
    percent,
  }) {
    const change = to - from;
    const words = [
      `${change > 0 ? '+' : ''}${format(change)}`,
      // Below 0 a percentage would say the opposite.
      ...(from > 0 ? [`(${percent((change / from) * 100)})`] : []),
      text('Bars: {count}', { count: last! - first! }),
    ];
    return [
      {
        fill: [
          [x0, y0],
          [x1, y0],
          [x1, y1],
          [x0, y1],
        ],
        color,
      },
      // Beyond the end, so that it covers nothing that is measured.
      { text: words.join('  '), at: [(x0 + x1) / 2, y1 + (y1 < y0 ? -12 : 12)], align: 'center', color },
    ];
  },
});
