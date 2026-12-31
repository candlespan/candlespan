import { expect, test } from 'vitest';
import { ellipse, rectangle, type FillShape, type LineShape, type Px } from '../../../src/drawings.ts';
import { isInside } from '../../../src/drawings/chart/geometry.ts';
import { pane } from '../../helpers/drawings/pane.ts';

const color = '#8b5cf6';
function drawn(one: Px, other: Px) {
  const shapes = ellipse.shapes({ ...pane, points: [one, other], prices: [110, 190], bars: [1, 2], inputs: { color } });
  return {
    fills: shapes.filter((shape): shape is FillShape => 'fill' in shape),
    lines: shapes.filter((shape): shape is LineShape => 'line' in shape).map(({ line }) => line),
  };
}
/** 1 on the curve in the box of two corners, less inside. */
const shareOf = ([x0, y0]: Px, [x1, y1]: Px, [x, y]: Px) =>
  Math.hypot((x - (x0 + x1) / 2) / ((x1 - x0) / 2), (y - (y0 + y1) / 2) / ((y1 - y0) / 2));

test.each([
  ['small', [100, 80], [112, 88]],
  ['wide', [20, 90], [280, 50]],
  ['from right to left, high', [180, 10], [150, 900]],
  ['much larger than the pane', [-1500, -1200], [1500, 1300]],
] as [string, Px, Px][])('%s: one closed line that stays at the curve', (_, one, other) => {
  const { lines } = drawn(one, other);
  lines.forEach(([start], i) => expect(start).toEqual(lines.at(i - 1)![1]));
  const radius = Math.max(Math.abs(other[0] - one[0]), Math.abs(other[1] - one[1])) / 2;
  for (const [[x0, y0], [x1, y1]] of lines) {
    expect(shareOf(one, other, [x0, y0])).toBeCloseTo(1, 9);
    expect((1 - shareOf(one, other, [(x0 + x1) / 2, (y0 + y1) / 2])) * radius).toBeLessThan(0.26);
  }
  // It touches all four sides of its box.
  const [xs, ys] = [0, 1].map((side) => lines.map(([start]) => start[side]!)) as [number[], number[]];
  expect([Math.min(...xs), Math.max(...xs)]).toEqual([one[0], other[0]].sort((a, b) => a - b));
  expect(Math.max(...ys) - Math.min(...ys)).toBeGreaterThan(0.99 * Math.abs(other[1] - one[1]));
  expect(lines.length).toBeLessThanOrEqual(256);
});

test('its inside is all of the ellipse and nothing more, without a line in it', () => {
  const [one, other] = [
    [20, 90],
    [280, 50],
  ] as const;
  const { fills } = drawn(one, other);
  expect(fills.every(({ outline }) => outline === false)).toBe(true);
  for (let x = 21; x < 280; x += 7) {
    for (let y = 48; y < 93; y += 1.5) {
      const share = shareOf(one, other, [x, y]);
      // A hair beside the curve either is right.
      if (Math.abs(share - 1) < 0.02) {
        continue;
      }
      expect([x, y, fills.some(({ fill }) => isInside(fill, x, y))]).toEqual([x, y, share < 1]);
    }
  }
});

test('one without a width or a height is a line', () => {
  for (const other of [
    [50, 90],
    [90, 50],
    [50, 50],
  ] as const) {
    const { lines, fills } = drawn([50, 50], other);
    expect([...lines, ...fills.map(({ fill }) => fill)].flat(2).every(Number.isFinite)).toBe(true);
    expect(Math.max(...lines.flat().map(([x]) => x))).toBe(other[0]);
  }
});

test('it is taken where the rectangle is, and waits for its first bar', () => {
  expect(ellipse.handles).toEqual(rectangle.handles);
  expect([ellipse.id, ellipse.group, ellipse.points, ellipse.time]).toEqual(['ellipse', 'Shapes', 2, 'slope']);
});
