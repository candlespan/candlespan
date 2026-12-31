import { COLOR, defineDrawing, numbersIn, type Px } from './define.ts';

/** From where a move began, through the levels of its way back at the time when it ended. */
export const fibonacciFan = /* @__PURE__ */ defineDrawing({
  id: 'fibonacci-fan',
  name: 'Fibonacci fan',
  group: 'Fibonacci',
  icon: 'M3 21L10 3M3 21L17 5M3 21L21 10M3 21L21 16',
  points: 2,
  endless: true,
  inputs: { color: COLOR, levels: { type: 'numbers', label: 'Levels', default: '0.236 0.382 0.5 0.618 0.786' } },
  shapes({ points: [start, end], prices: [from, to], inputs: { color, levels }, y, number }) {
    const move = { line: [start, end], color, dashed: true } as const;
    // At one time all of them would be the same line.
    if (start[0] === end[0]) {
      return [move];
    }
    const extend = end[0] > start[0] ? 'right' : 'left';
    return [
      move,
      ...numbersIn(levels)!.flatMap((level) => {
        const through: Px = [end[0], y(to + (from - to) * level)];
        return [
          { line: [start, through], extend, color },
          { text: number(level), at: [end[0] + 4, through[1] - 9], color },
        ] as const;
      }),
    ];
  },
});
