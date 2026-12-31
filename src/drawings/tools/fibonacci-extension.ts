import { COLOR, defineDrawing, EXTEND, numbersIn } from './define.ts';

/** How far the next move could go: a move from the first point to the second one, counted again from the third. */
export const fibonacciExtension = /* @__PURE__ */ defineDrawing({
  id: 'fibonacci-extension',
  name: 'Fibonacci extension',
  group: 'Fibonacci',
  icon: 'M3 20l5-9 4 5M15 4h6M15 9h6M15 14h6M15 19h6',
  points: 3,
  time: 'ends',
  inputs: {
    color: COLOR,
    extend: { ...EXTEND, default: 'right' },
    levels: { type: 'numbers', label: 'Levels', default: '0 0.618 1 1.272 1.618 2.618' },
  },
  shapes({ points: [a, b, c], prices: [from, to, start], inputs: { color, extend, levels }, y, format, number }) {
    // A line without a width would not go on to the right.
    const right = c[0] + Math.max(1, Math.abs(b[0] - a[0]));
    // Not for levels that have left the picture at the left. At the right the labels go along.
    const isSeen = extend !== 'none' || right >= 0;
    return [
      { line: [a, b], color, dashed: true },
      { line: [b, c], color, dashed: true },
      ...numbersIn(levels)!.flatMap((level) => {
        const price = start + (to - from) * level;
        const height = y(price);
        return [
          {
            line: [
              [c[0], height],
              [right, height],
            ],
            extend: extend === 'none' ? undefined : extend,
            color,
          } as const,
          ...(isSeen
            ? [
                {
                  text: `${number(level)} (${format(price)})`,
                  at: [extend === 'both' ? 4 : Math.max(4, c[0] + 4), height - 9],
                  color,
                } as const,
              ]
            : []),
        ];
      }),
    ];
  },
});
