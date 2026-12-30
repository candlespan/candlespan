import { test } from 'vitest';
import type { Indicator, InputValues } from '../../src/indicators/define.ts';
import type { Bar } from '../../src/types.ts';
import { coarse, generateBars } from './bars.ts';
import { expectClose, valuesOf } from './indicator-values.ts';
import { numbers } from './numbers.ts';

export type Lines = Record<string, number[]>;
/** The inputs for these bars, and what a second calculation gives with them. A list alone is the plot `value`. */
export type Case = readonly [
  Indicator,
  (bars: readonly Bar[], pick: (from: number, to: number) => number) => readonly [InputValues, Lines | number[]],
];

export function compareWithSecond(cases: Record<string, Case>): void {
  test.each(Object.entries(cases))(
    '%s: a second calculation gives the same, for random bars and lengths',
    (_, [indicator, slow]) => {
      const pick = numbers(20261228);
      for (let seed = 0; seed < 60; seed++) {
        const fine = generateBars(pick(1, 200), { seed });
        const bars = seed % 2 ? coarse(fine) : fine;
        const [inputs, expected] = slow(bars, pick);
        expectClose(valuesOf(indicator, bars, inputs), Array.isArray(expected) ? { value: expected } : expected, 6);
      }
    },
  );
}

export const gaps = (count: number) => Array<number>(count).fill(NaN);
export const candle = (high: number, low: number, close: number, i: number, volume?: number): Bar => ({
  time: i * 86_400_000,
  open: close,
  high,
  low,
  close,
  ...(volume !== undefined && { volume }),
});
export const traded = (pairs: readonly (readonly [close: number, volume: number])[]) =>
  pairs.map(([close, volume], i) => candle(close, close, close, i, volume));
