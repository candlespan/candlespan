import { COLOR, defineDrawing, SIZE, TEXT, type Shape, type ToDraw } from './define.ts';

/** The price of a place, written beside it. */
export const priceLabel = /* @__PURE__ */ defineDrawing({
  id: 'price-label',
  name: 'Price label',
  group: 'Notes',
  icon: 'M3 12l5-6h13v12H8zM12 12h5',
  points: 1,
  inputs: { text: TEXT, color: COLOR, size: SIZE },
  shapes: ({ points: [[x, y]], prices: [price], inputs: { text, color, size }, format }) => [
    {
      line: [
        [x, y],
        [x + 10, y],
      ],
      color,
      width: 2,
    },
    { text: `${text} ${format(price)}`.trim(), at: [x + 16, y], color, size: Number(size) },
  ],
});

const INPUTS = { text: TEXT, color: COLOR } as const;

/** Its tip is at the point. `side`: 1 for a body below it, -1 for one above. */
const arrowTo = (
  { points: [[x, y]], inputs: { text, color } }: ToDraw<typeof INPUTS, 1>,
  side: 1 | -1,
): readonly Shape[] => [
  {
    fill: [
      [x, y],
      [x + 7, y + side * 9],
      [x - 7, y + side * 9],
    ],
    color,
    opacity: 1,
  },
  {
    line: [
      [x, y + side * 9],
      [x, y + side * 18],
    ],
    color,
    width: 5,
  },
  ...(text ? [{ text, at: [x, y + side * 32], align: 'center', color } as const] : []),
];

/** Below a bar, such as where somebody has bought. */
export const arrowUp = /* @__PURE__ */ defineDrawing({
  id: 'arrow-up',
  name: 'Arrow up',
  group: 'Notes',
  icon: 'M12 4l6 7h-4v9h-4v-9H6z',
  points: 1,
  inputs: INPUTS,
  shapes: (drawing) => arrowTo(drawing, 1),
});

/** Above a bar. */
export const arrowDown = /* @__PURE__ */ defineDrawing({
  id: 'arrow-down',
  name: 'Arrow down',
  group: 'Notes',
  icon: 'M12 20l6-7h-4V4h-4v9H6z',
  points: 1,
  inputs: INPUTS,
  shapes: (drawing) => arrowTo(drawing, -1),
});
