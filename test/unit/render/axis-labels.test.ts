import { expect, test } from 'vitest';
import { placeAxisLabels, tagHeight, tagMiddle } from '../../../src/render/axis-labels.ts';

/** A pane of 300 with the range 0 to 300. */
const pane = { height: 300, y: (value: number) => 300 - value };

type Tag = Parameters<typeof placeAxisLabels>[2];

/** The place of each label, and whether it can be read. */
const place = (values: readonly number[], lastTag: Tag = null, covered?: number) =>
  placeAxisLabels(
    values.map((value) => ({ pane: 0, value, text: `at ${value}`, color: 'red' })),
    pane,
    lastTag,
    covered,
  ).map(({ label, y, legible }) => [label.text, y, legible]);

test('a label stands at its value', () => {
  expect(place([180])).toEqual([['at 180', 120, true]]);
});

test('at the edge it stays inside, outside there is none', () => {
  expect(place([301, 300, 200, -1, 0])).toEqual([
    ['at 300', 9, true],
    ['at 200', 100, true],
    ['at 0', 291, true],
  ]);
  expect(place([299])).toEqual([['at 299', 9, true]]);
});

test('the later one keeps its text', () => {
  expect(place([180, 170])).toEqual([
    ['at 180', 120, false],
    ['at 170', 130, true],
  ]);
  expect(place([170, 180])).toEqual([
    ['at 170', 130, false],
    ['at 180', 120, true],
  ]);
  expect(place([180, 165])).toEqual([
    ['at 180', 120, true],
    ['at 165', 135, true],
  ]);
  // Not only the next one counts, and where they are painted: both of these are moved inside.
  expect(place([180, 20, 170]).map(([, , legible]) => legible)).toEqual([false, true, true]);
  expect(place([300, 290]).map(([, , legible]) => legible)).toEqual([false, true]);
});

test('the last price keeps its text', () => {
  const beside = (top: number, bottom: number) => place([180], { top, bottom })[0]![2];
  expect([beside(117, 135), beside(126, 144), beside(105, 123), beside(96, 114)]).toEqual([false, true, false, true]);
  // One that would cover only a part of the digits.
  expect([beside(125, 143), beside(97, 115)]).toEqual([false, false]);
  // A taller tag.
  expect(beside(90, 126)).toBe(false);
});

test('without a range there is none', () => {
  const label = { pane: 1, value: 5, text: '5', color: 'red' };
  expect(placeAxisLabels([label], { height: 300, y: () => NaN }, null)).toEqual([]);
});

test('a pane that is lower than a label has none', () => {
  const label = { pane: 1, value: 5, text: '5', color: 'red' };
  const count = (height: number) => placeAxisLabels([label], { height, y: () => height / 2 }, null).length;
  expect([0, 17, 18].map(count)).toEqual([0, 0, 1]);
});

test('one that the legend would cut is left out, and takes no text away', () => {
  expect(place([280, 272], null, 14)).toEqual([
    ['at 280', 20, false],
    ['at 272', 28, true],
  ]);
  expect(place([272, 280], null, 14.1)).toEqual([['at 272', 28, true]]);
});

test('a tag with two lines stays inside', () => {
  expect([tagHeight(1), tagHeight(2)]).toEqual([18, 32]);
  expect([0, 300, 150].map((y) => tagMiddle(y, 300, 32))).toEqual([16, 284, 150]);
  expect([0, 300].map((y) => tagMiddle(y, 300))).toEqual([9, 291]);
});

test('a label next to a tag with two lines', () => {
  const tag = { top: 104, bottom: 136 };
  expect([98, 99, 141, 142].map((y) => place([300 - y], tag)[0]![2])).toEqual([true, false, false, true]);
});
