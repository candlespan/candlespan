import { expect, test } from 'vitest';
import { drawCandle } from '../../../src/chart-types/candle.ts';
import type { Layer } from '../../../src/module-types.ts';
import { candleWidths } from '../../../src/render/candles.ts';
import { drawChart, drawType } from '../../helpers/drawn-type.ts';
import { randomSource } from '../../helpers/markets.ts';

const plain: Layer = {
  draw(painter, frame) {
    for (let i = frame.from; i <= frame.to; i++) {
      const bar = frame.bars[i]!;
      drawCandle(painter, frame, i, bar, bar.close >= bar.open ? frame.theme.up : frame.theme.down);
    }
  },
};

test('the same pixels as the candles of the chart', () => {
  const random = randomSource(7);
  const candle = (open: number, high: number, low: number, close: number) => ({ time: 0, open, high, low, close });
  const bars = Array.from({ length: 200 }, (_, i) => {
    if (i === 199) {
      return candle(9, 9, 9, 9); // the lowest one, at the edge of the pane
    }
    // Begin in the last half pixel above the edge when the range cuts them: a body, and a wick.
    if (i === 198) {
      return candle(30, 50, 10, 15);
    }
    if (i === 197) {
      return candle(20, 30, 12, 14);
    }
    const [open, close] = [20 + 60 * random(), 20 + 60 * random()];
    if (i % 5 === 0) {
      return candle(open, open, open, open);
    }
    return candle(
      open,
      Math.max(open, close) + 10 * random(),
      Math.min(open, close) - 10 * random(),
      i % 5 === 1 ? open : close,
    );
  });
  const wrong: string[] = [];
  for (const dpr of [1, 1.25, 1.5, 2, 3]) {
    for (const barWidth of [0.5, 1, 2.9, 3, 8, 50]) {
      for (const wicks of [true, false]) {
        const { wick, body } = candleWidths(barWidth, dpr, 0.7);
        // The chart then has a body as wide as its wick too, which lies on it, or one pixel below it. A frame does not say so.
        const both = wicks && body === wick && barWidth * dpr >= 3;
        for (const range of both ? [undefined] : [undefined, { min: 29.95, max: 70 }]) {
          const view = { bars, from: 0, to: 199, barWidth, dpr, height: 100, wicks, range };
          const wanted = drawChart(view).filter((_, i) => !both || i % 2 === 0);
          expect(wanted.length).toBeGreaterThan(100);
          if (JSON.stringify(drawType(plain, view)) !== JSON.stringify(wanted)) {
            wrong.push(`dpr ${dpr} barWidth ${barWidth} wicks ${wicks} from ${range?.min}`);
          }
        }
      }
    }
  }
  expect(wrong).toEqual([]);
});
