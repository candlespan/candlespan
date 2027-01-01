import { expect, test } from 'vitest';
import { ellipse, rectangle, type FillShape, type Px } from '../../../src/drawings.ts';
import { edgesOf, isInside } from '../../../src/drawings/chart/geometry.ts';
import { pane } from '../../helpers/drawings/pane.ts';

const color = '#8b5cf6';
function drawn(one: Px, other: Px) {
  const shapes = ellipse.shapes({ ...pane, points: [one, other], prices: [110, 190], bars: [1, 2], inputs: { color } });
  expect(shapes).toEqual([{ fill: expect.any(Array), color }]);
  const { fill } = shapes[0] as FillShape;
  return { fill, lines: fill.map((corner, i) => [corner, fill[(i + 1) % fill.length]!] as const) };
}
/** 1 on the curve in the box of two corners, less inside. */
const shareOf = ([x0, y0]: Px, [x1, y1]: Px, [x, y]: Px) =>
  Math.hypot((x - (x0 + x1) / 2) / ((x1 - x0) / 2), (y - (y0 + y1) / 2) / ((y1 - y0) / 2));

test.each([
  ['small', [100, 80], [112, 88]],
  ['wide', [20, 90], [280, 50]],
  ['from right to left, high', [180, 10], [150, 900]],
  ['much larger than the pane', [-1500, -1200], [1500, 1300]],
] as [string, Px, Px][])('%s: its edge stays at the curve', (_, one, other) => {
  const { lines } = drawn(one, other);
  const radius = Math.max(Math.abs(other[0] - one[0]), Math.abs(other[1] - one[1])) / 2;
  for (const [[x0, y0], [x1, y1]] of lines) {
    expect(shareOf(one, other, [x0, y0])).toBeCloseTo(1, 9);
    expect((1 - shareOf(one, other, [(x0 + x1) / 2, (y0 + y1) / 2])) * radius).toBeLessThan(
      radius > 1000 ? 0.12 : 0.063,
    );
  }
  // It touches all four sides of its box.
  const [xs, ys] = [0, 1].map((side) => lines.map(([start]) => start[side]!)) as [number[], number[]];
  expect([Math.min(...xs), Math.max(...xs)]).toEqual([one[0], other[0]].sort((a, b) => a - b));
  expect([Math.min(...ys), Math.max(...ys)]).toEqual([one[1], other[1]].sort((a, b) => a - b));
  expect(lines.length).toBeLessThanOrEqual(256);
});

test('each corner has one above or below it at exactly the same x, and a small one has few', () => {
  const { fill } = drawn([101.3, 77.7], [188.9, 40.1]);
  expect(edgesOf(fill)[0]).toHaveLength(fill.length + 2);
  // It begins at the left, in the middle.
  expect(fill[0]).toEqual([expect.closeTo(101.3, 9), expect.closeTo(58.9, 9)]);
  expect(drawn([100, 80], [112, 88]).fill).toHaveLength(24);
  expect(fill.length).toBeLessThan(80);
});

test('its inside is all of the ellipse and nothing more', () => {
  const [one, other] = [
    [20, 90],
    [280, 50],
  ] as const;
  const { fill } = drawn(one, other);
  for (let x = 21; x < 280; x += 7) {
    for (let y = 48; y < 93; y += 1.5) {
      const share = shareOf(one, other, [x, y]);
      // A hair beside the curve either is right.
      if (Math.abs(share - 1) < 0.02) {
        continue;
      }
      expect([x, y, isInside(fill, x, y)]).toEqual([x, y, share < 1]);
    }
  }
});

test('one without a width or a height is a line', () => {
  for (const other of [
    [50, 90],
    [90, 50],
    [50, 50],
  ] as const) {
    const { fill } = drawn([50, 50], other);
    expect(fill.flat().every(Number.isFinite)).toBe(true);
    expect(Math.max(...fill.map(([x]) => x))).toBe(other[0]);
  }
});

test('it is taken where the rectangle is, and waits for its first bar', () => {
  expect(ellipse.handles).toEqual(rectangle.handles);
  expect([ellipse.id, ellipse.group, ellipse.points, ellipse.time]).toEqual(['ellipse', 'Shapes', 2, 'slope']);
});
