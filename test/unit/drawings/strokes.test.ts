import { expect, test } from 'vitest';
import { grabbed, paintHandles, paintStroke, strokesOf } from '../../../src/drawings/chart/strokes.ts';
import type { LineShape, Px } from '../../../src/drawings/tools/define.ts';
import type { Painter } from '../../../src/module-types.ts';

const size = { width: 600, height: 300 };
const strokes = (one: Px, other: Px, extend?: LineShape['extend'], width = 2) =>
  strokesOf([{ line: [one, other], extend, color: '#8b5cf6', width }], size);

/** The calls of `line`. Every other one fails. */
function painted(paint: (painter: Painter) => void) {
  const calls: { points: number[]; width: number; color: string }[] = [];
  paint({ line: (points, width, color) => void calls.push({ points: Array.from(points), width, color }) } as Painter);
  return calls;
}

/** Where the dots of a line stand. */
function dots(one: Px, other: Px, extend?: LineShape['extend']): Px[] {
  const calls = painted((painter) => paintStroke(painter, strokes(one, other, extend)[0]!, 'red', true));
  expect(calls).toHaveLength(1);
  const { points } = calls[0]!;
  const found = Array.from({ length: points.length / 6 }, (_, i) => points.slice(i * 6, i * 6 + 6));
  expect(found.every(([x0, y0, x1, y1, ...gap]) => x0 === x1 && y0 === y1 && gap.every(Number.isNaN))).toBe(true);
  return found.map(([x, y]) => [x!, y!]);
}

const line = [
  [445, 190.5],
  [545, 138],
] as const;

test('a line inside stays as it is', () => {
  expect(strokes(...line)).toEqual([
    { line: [445, 190.5, 545, 138], skipped: 0, color: '#8b5cf6', width: 2, dashed: false },
  ]);
});

test('a line is 1 px wide unless it says more', () => {
  expect(strokesOf([{ line, color: 'red' }], size)[0]!.width).toBe(1);
});

test('right: up to the edge of the box', () => {
  const [stroke] = strokes(...line, 'right');
  const [x0, y0, x1, y1] = stroke!.line;
  expect([x0, y0, x1, stroke!.skipped]).toEqual([445, 190.5, 602, 0]);
  expect(y1).toBeCloseTo(108.075, 9);
  // Set from right to left it goes to the same side, and the way before its first point is negative.
  const back = strokes(line[1], line[0], 'right')[0]!;
  expect(back.line.map((value) => Number(value.toFixed(3)))).toEqual([602, 108.075, 445, 190.5]);
  expect(back.skipped).toBeCloseTo(-Math.hypot(57, 29.925), 9);
});

test('left: the other way', () => {
  for (const [one, other] of [line, [line[1], line[0]]] as const) {
    const { line: found } = strokes(one, other, 'left')[0]!;
    expect(Math.min(found[0], found[2])).toBeCloseTo(232.619, 3);
    expect(Math.max(found[0], found[2])).toBeCloseTo(545, 9);
  }
});

test('both: from one edge to the other', () => {
  const [stroke] = strokes(...line, 'both');
  expect(stroke!.line.map((value) => Number(value.toFixed(3)))).toEqual([232.619, 302, 602, 108.075]);
});

test('upright: no extension', () => {
  expect(strokes([100, 50], [100, 90], 'both')).toEqual(strokes([100, 50], [100, 90]));
});

test('far outside, or without a place: none', () => {
  expect(strokes([1e9, 10], [1e9, 20])).toEqual([]);
  expect(strokes([10, 10], [20, Infinity])).toEqual([]);
  expect(strokes([10, NaN], [20, 10], 'both')).toEqual([]);
});

test('a line that is not dotted is painted as it is, in the color that it is given', () => {
  const [stroke] = strokes(...line);
  expect(painted((painter) => paintStroke(painter, stroke!, 'red', false))).toEqual([
    { points: [445, 190.5, 545, 138], width: 2, color: 'red' },
  ]);
});

test('dots three widths apart, in one call', () => {
  expect(dots([0, 50], [30, 50])).toEqual([0, 6, 12, 18, 24, 30].map((x) => [x, 50]));
  expect(dots([5, 50], [5, 50])).toEqual([[5, 50]]);
});

test('dots stand still while the chart moves', () => {
  expect(dots([-10, 50], [20, 50])).toEqual([2, 8, 14, 20].map((x) => [x, 50]));
  // Also on the way to the left of the first point.
  expect(dots([20, 50], [30, 50], 'both').slice(0, 3)).toEqual([2, 8, 14].map((x) => [x, 50]));
});

test('a level line of 1e12 px has as many dots as fit into the picture', () => {
  const { length } = dots([-5e11, 50], [5e11, 50]);
  expect(length).toBeGreaterThanOrEqual(100);
  expect(length).toBeLessThanOrEqual(101);
});

test('a line from far above to far below has no more dashes than fit into the picture', () => {
  // Beside its length in pixels a dash is lost: counted from the first point there were 58,000.
  const line = [
    [100, -6.5e21],
    [300, 6.5e21],
  ] as const;
  const [stroke] = strokesOf([{ line, color: 'red', width: 2, dashed: true }], size);
  const [{ points } = { points: [] }] = painted((painter) => paintStroke(painter, stroke!, 'red', false));
  expect(points.length / 6).toBeLessThanOrEqual(17);
});

test('handles: two dots on each other per point', () => {
  const colors = { line: 'violet', background: 'black' };
  for (const [finger, border, inner] of [
    [false, 10.5, 7.5],
    [true, 25.5, 22.5],
  ] as const) {
    expect(painted((painter) => paintHandles(painter, line, colors, finger))).toEqual(
      line.flatMap(([x, y]) => [
        { points: [x, y, x, y], width: border, color: 'violet' },
        { points: [x, y, x, y], width: inner, color: 'black' },
      ]),
    );
  }
});

test('grabbed: the line, a handle, nothing', () => {
  const found = strokes(...line);
  const on = grabbed(found, [], { x: 495, y: 170, reach: 6 })!;
  expect(on.distance).toBeCloseTo(5.09, 2);
  expect(on.handle).toBeNull();
  expect(grabbed(found, [], { x: 495, y: 170, reach: 5 })).toBeNull();
  // The line itself is nearer there.
  expect(grabbed(found, line, { x: 548, y: 142, reach: 6 })).toEqual({ distance: 5, handle: 1 });
  expect(grabbed([], [], { x: 1, y: 1, reach: 6 })).toBeNull();
});

test('grabbed: the nearer one of two handles, and at one place the last one', () => {
  const at = { x: 10, y: 10, reach: 6 };
  expect(
    grabbed(
      [],
      [
        [10, 11],
        [10, 13],
      ],
      at,
    ),
  ).toEqual({ distance: 1, handle: 0 });
  expect(
    grabbed(
      [],
      [
        [10, 13],
        [10, 11],
      ],
      at,
    ),
  ).toEqual({ distance: 1, handle: 1 });
  expect(
    grabbed(
      [],
      [
        [10, 11],
        [10, 11],
      ],
      at,
    ),
  ).toEqual({ distance: 1, handle: 1 });
});

test('dashes stand still while the chart moves, and a guess is dotted also then', () => {
  const dashesOf = (from: number, dotted = false) => {
    const [stroke] = strokesOf(
      [
        {
          line: [
            [from, 50],
            [from + 60, 50],
          ],
          color: 'red',
          width: 2,
          dashed: true,
        },
      ],
      size,
    );
    const [{ points } = { points: [] }] = painted((painter) => paintStroke(painter, stroke!, 'red', dotted));
    return Array.from({ length: points.length / 6 }, (_, i) => [points[i * 6]!, points[i * 6 + 2]!]);
  };
  expect(dashesOf(100)).toEqual([
    [100, 108],
    [118, 126],
    [136, 144],
    [154, 160],
  ]);
  // Cut at the edge, 2 px beyond it: the first one is the rest of a dash.
  expect(dashesOf(-6)).toEqual([
    [-2, 2],
    [12, 20],
    [30, 38],
    [48, 54],
  ]);
  expect(dashesOf(100, true)[1]).toEqual([106, 106]);
});

test('a width that is no width costs the tool and not the page: a dash of -2 px would never reach the end of its line', () => {
  for (const width of [-2, 0, NaN, Infinity]) {
    expect(() =>
      strokesOf(
        [
          {
            line: [
              [0, 50],
              [60, 50],
            ],
            color: 'red',
            width,
            dashed: true,
          },
        ],
        size,
      ),
    ).toThrow('width');
  }
  const [thin] = strokesOf(
    [
      {
        line: [
          [0, 50],
          [600, 50],
        ],
        color: 'red',
        width: 1e-6,
      },
    ],
    size,
  );
  expect(painted((painter) => paintStroke(painter, thin!, 'red', true))[0]!.points.length).toBeLessThan(6 * 250);
});

test('dashes run on around a corner, and begin anew where a line does', () => {
  const look = { color: 'red', width: 2, dashed: true };
  const corners: readonly Px[] = [
    [10, 10],
    [60, 10],
    [60, 40],
    [100, 40],
  ];
  const joined = corners.slice(1).map((corner, i): LineShape => ({ line: [corners[i]!, corner], ...look }));
  const skipped = (...shapes: LineShape[]) => strokesOf(shapes, size).map((stroke) => stroke.skipped);
  expect(skipped(...joined)).toEqual([0, 50, 80]);
  // Also when the first ones are out of the picture.
  const moved = joined.map(({ line: [[x0, y0], [x1, y1]] }): LineShape => ({
    line: [
      [x0 - 80, y0],
      [x1 - 80, y1],
    ],
    ...look,
  }));
  expect(skipped(...moved)).toEqual([98]);
  const [first, second, third] = joined as [LineShape, LineShape, LineShape];
  expect(skipped(first, { ...second, color: 'blue' }, third)).toEqual([0, 0, 0]);
  expect(skipped(first, { ...second, width: 3 })).toEqual([0, 0]);
  expect(skipped(first, { ...second, dashed: false })).toEqual([0, 0]);
  expect(skipped(first, third)).toEqual([0, 0]);
  expect(skipped({ ...first, extend: 'left' }, second)[1]).toBe(0);
  // One without a place, as a level below 0 on a logarithm, takes only itself away.
  expect(skipped({ ...first, line: [[10, NaN], first.line[1]] }, second, third)).toEqual([0, 30]);
  expect(
    skipped(first, {
      ...third,
      line: [
        [60, 10],
        [90, 10],
      ],
      extend: 'right',
    })[1],
  ).toBe(0);
});
