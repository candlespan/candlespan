import { COLOR, defineDrawing, EXTEND, numbersIn } from './define.ts';

/** How far a move has gone back. It is drawn from where the move began to where it ended, and 0 is at its end. */
export const fibonacci = /* @__PURE__ */ defineDrawing({
  id: 'fibonacci',
  name: 'Fibonacci retracement',
  group: 'Fibonacci',
  icon: 'M3 5h18M3 11h18M3 15h18M3 20h18',
  key: 'KeyF',
  points: 2,
  time: 'ends',
  inputs: {
    color: COLOR,
    extend: EXTEND,
    levels: { type: 'numbers', label: 'Levels', default: '0 0.236 0.382 0.5 0.618 0.786 1' },
  },
  shapes({ points: [start, end], prices: [from, to], inputs: { color, extend, levels }, y, format, number }) {
    const left = Math.min(start[0], end[0]);
    // Both can stand at one place, as two that are older than the loaded bars. A line without a length would not go on.
    const right = Math.max(start[0], end[0], extend === 'none' ? left : left + 1);
    // Not for levels that have left the picture at the left. At the right the labels go along.
    const isSeen = extend !== 'none' || right >= 0;
    return [
      { line: [start, end], color, dashed: true },
      ...numbersIn(levels)!.flatMap((level) => {
        const price = to + (from - to) * level;
        const height = y(price);
        return [
          {
            line: [
              [left, height],
              [right, height],
            ],
            extend: extend === 'none' ? undefined : extend,
            color,
          } as const,
          ...(isSeen
            ? [
                {
                  text: `${number(level)} (${format(price)})`,
                  at: [extend === 'both' ? 4 : Math.max(4, left + 4), height - 9],
                  color,
                } as const,
              ]
            : []),
        ];
      }),
    ];
  },
});
