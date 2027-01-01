import { expect, test } from 'vitest';
import { inside, edgesOf, isInside } from '../../../src/drawings/chart/geometry.ts';
import { distanceTo, type Segment } from '../../../src/scale/near-line.ts';
import { numbers } from '../../helpers/numbers.ts';

const box = { left: 0, top: 0, right: 100, bottom: 100 };

test.each<[Segment, number, number, readonly [number, number] | null]>([
  [[10, 10, 20, 20], 0, 1, [0, 1]],
  [[10, 10, 20, 20], 0, Infinity, [0, 9]],
  [[10, 10, 20, 20], -Infinity, Infinity, [-1, 9]],
])('the shares of what is inside: %j from %s to %s', (line, from, to, part) => {
  expect(inside(line, box, from, to)).toEqual(part);
});

test('a line outside, and one whose extension comes in', () => {
  expect(inside([-10, 50, -5, 50], box, 0, 1)).toBeNull();
  expect(inside([-10, 50, -5, 50], box, 0, Infinity)).toEqual([2, 22]);
});

test('level, upright and without a length', () => {
  expect(inside([-50, 5, 150, 5], box, 0, 1)).toEqual([0.25, 0.75]);
  expect(inside([5, 150, 5, -50], box, 0, 1)).toEqual([0.25, 0.75]);
  expect(inside([-50, 101, 150, 101], box, 0, 1)).toBeNull();
  expect(inside([-1, -50, -1, 150], box, 0, 1)).toBeNull();
  expect(inside([5, 5, 5, 5], box, 0, 1)).toEqual([0, 1]);
  expect(inside([5, 105, 5, 105], box, 0, 1)).toBeNull();
});

test('20,000 random lines: every point of the part is in the box, and the points just before and after it are not', () => {
  const next = numbers(1);
  const NEAR = 1e-6;
  let [parts, none] = [0, 0];
  const wrong: Segment[] = [];
  for (let i = 0; i < 20_000; i++) {
    const line: Segment = [next(-150, 250), next(-150, 250), next(-150, 250), next(-150, 250)];
    const [from, to] = [next(0, 1) ? 0 : -Infinity, next(0, 1) ? 1 : Infinity];
    const isIn = (share: number, slack: number) =>
      [0, 1].every((axis) => {
        const at = line[axis]! + share * (line[axis + 2]! - line[axis]!);
        return at >= -slack && at <= 100 + slack;
      });
    const part = inside(line, box, from, to);
    if (!part) {
      none++;
      for (let share = Math.max(from, -20); share <= Math.min(to, 20); share += 0.05) {
        if (isIn(share, -NEAR)) {
          wrong.push(line);
        }
      }
      continue;
    }
    if (line[0] === line[2] && line[1] === line[3]) {
      continue;
    }
    parts++;
    const right =
      part[0] <= part[1] &&
      [0, 0.3, 0.7, 1].every((share) => isIn(part[0] + share * (part[1] - part[0]), NEAR)) &&
      (part[0] === from || !isIn(part[0] - 1e-3, 0)) &&
      (part[1] === to || !isIn(part[1] + 1e-3, 0));
    if (!right) {
      wrong.push(line);
    }
  }
  expect(wrong).toEqual([]);
  expect(Math.min(parts, none)).toBeGreaterThan(2000);
});

test('the distance goes to the nearest end, not to the endless line', () => {
  expect(distanceTo([0, 0, 10, 0], 5, 3)).toBe(3);
  expect(distanceTo([0, 0, 10, 0], 13, 4)).toBe(5);
  expect(distanceTo([0, 0, 10, 0], -3, 4)).toBe(5);
  expect(distanceTo([5, 5, 5, 5], 8, 9)).toBe(5);
});

test('the upper and the lower edge of a triangle and of a leaning box, and what is inside', () => {
  const triangle = [
    [0, 0],
    [10, 0],
    [5, 10],
  ] as const;
  expect(edgesOf(triangle)).toEqual([
    [0, 0, 5, 0, 10, 0],
    [0, 0, 5, 10, 10, 0],
  ]);
  const box = [
    [0, 0],
    [10, 10],
    [10, 30],
    [0, 20],
  ] as const;
  expect(edgesOf(box)).toEqual([
    [0, 0, 10, 10],
    [0, 20, 10, 30],
  ]);
  // Any number of corners, here a stop sign from its lower left one on, against the clock.
  const eight = [
    [10, 30],
    [20, 30],
    [30, 20],
    [30, 10],
    [20, 0],
    [10, 0],
    [0, 10],
    [0, 20],
  ] as const;
  expect(edgesOf(eight)).toEqual([
    [0, 10, 10, 0, 20, 0, 30, 10],
    [0, 20, 10, 30, 20, 30, 30, 20],
  ]);
  expect(
    [
      [5, 5],
      [5, 4],
      [5, 25],
      [5, 26],
      [-1, 5],
      [11, 20],
    ].map(([x, y]) => isInside(box, x!, y!)),
  ).toEqual([true, false, true, false, false, false]);
});
