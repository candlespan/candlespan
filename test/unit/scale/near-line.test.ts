import { expect, test } from 'vitest';
import { nearLine } from '../../../src/scale/near-line.ts';

const { NaN: gap } = Number;
/** A bar every 10 px. */
const frame = { x: (index: number) => index * 10, index: (x: number) => Math.round(x / 10) };
const from = (heights: readonly number[], x: number, y: number) =>
  nearLine(frame, { x, y, reach: 6 }, (bar) => heights[bar] ?? gap);

test('the nearest piece counts, also between two bars and on a steep one', () => {
  expect(from([50, 50, 50], 13, 46)).toBe(4);
  // From (10, 0) to (20, 300): at half of its height the line is at 15.
  expect(from([0, 0, 300, 300], 15, 150)).toBeCloseTo(0);
  expect(from([0, 0, 300, 300], 18, 150)).toBeCloseTo(3, 1);
});

test('there is nothing in a gap and beside the line', () => {
  expect(from([50, gap, gap, 50], 15, 50)).toBe(Infinity);
  expect(from([50, 50], 60, 50)).toBe(Infinity);
});

test.each([
  [13, 'right'],
  [27, 'left'],
])('with narrow bars a peak some bars beside the pointer counts too, at x %i to its %s', (x) => {
  const narrow = { x: (index: number) => index * 2, index: (at: number) => Math.round(at / 2) };
  // The peak is at x 20, and the pointer 200 px above the rest of the line.
  const at = nearLine(narrow, { x, y: 100, reach: 8 }, (bar) => (bar === 10 ? 0 : 300));
  expect(at).toBeGreaterThan(5);
  expect(at).toBeLessThan(7);
});
