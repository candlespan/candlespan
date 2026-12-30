import { expect, test } from 'vitest';
import { startsBefore } from '../../../src/drawings/chart/placed.ts';
import { horizontalLine } from '../../../src/drawings/tools/horizontal-line.ts';
import { trendLine } from '../../../src/drawings/tools/trend-line.ts';
import { LINE, TIMES } from '../../helpers/drawings/frames.ts';

const line = { points: LINE, inputs: { extend: 'none' } };

test('a line needs the bar that it starts at, and the one before it', () => {
  expect([88, 89, 99].map((i) => startsBefore(TIMES[i]!, line, trendLine))).toEqual([false, true, true]);
});

test('one that ends before the bars that stay is needed only when it goes on', () => {
  const after = TIMES[99]! + 10 * 3_600_000;
  expect(startsBefore(after, line, trendLine)).toBe(false);
  expect(startsBefore(after, { ...line, inputs: { extend: 'right' } }, trendLine)).toBe(true);
});

test('a price without a time needs no bar', () => {
  expect(startsBefore(TIMES[95]!, line, horizontalLine)).toBe(false);
});
