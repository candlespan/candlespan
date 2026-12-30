import { expect, test } from 'vitest';
import { tagsApart } from '../../../src/other-symbols/tags-apart.ts';

// A tag is 18 px high, and the one of the last price in percent 32 px. Between two of them is 1 px.
const last = (y: number) => ({ y, lines: 2 });

test('tags with room stay at their prices', () => {
  expect(tagsApart([100, 200, 119], 400, last(300))).toEqual([100, 200, 119]);
});

test('tags that touch make room for each other, each as little as it can', () => {
  expect(tagsApart([100, 100], 400, null)).toEqual([90.5, 109.5]);
  expect(tagsApart([110, 100], 400, null)).toEqual([114.5, 95.5]);
  expect(tagsApart([100, 100, 120, 200], 400, null)).toEqual([
    87.66666666666667, 106.66666666666667, 125.66666666666667, 200,
  ]);
});

test('the last price stays, and those beside it keep their side', () => {
  expect(tagsApart([95, 105], 400, last(100))).toEqual([74, 126]);
  expect(tagsApart([95, 90, 105], 400, last(100))).toEqual([74, 55, 126]);
});

test('at an edge the others make room', () => {
  // 2 is drawn at 9, which is the edge.
  expect(tagsApart([2, 4], 400, null)).toEqual([2, 28]);
  expect(tagsApart([399, 398], 400, null)).toEqual([399, 372]);
  expect(tagsApart([380], 400, last(500))).toEqual([358]);
  // Above the last price there is room for one.
  expect(tagsApart([20, 30], 400, last(50))).toEqual([20, 76]);
});

test('one that is out of view stays out, and moves nobody', () => {
  expect(tagsApart([-20, 4, 420], 400, null)).toEqual([-20, 4, 420]);
  expect(tagsApart([NaN, 100], 400, null)).toEqual([NaN, 100]);
});

test('too many for the pane: all stay where their prices are', () => {
  expect(tagsApart([10, 12, 14], 50, null)).toEqual([10, 12, 14]);
  expect(tagsApart([10, 50], 60, last(35))).toEqual([10, 50]);
});
