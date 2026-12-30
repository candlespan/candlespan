import { expect, test } from 'vitest';
import { labelsOf, placedIn, TARGET } from '../../../src/alerts/labels.ts';
import { readAlert } from '../../../src/alerts/read.ts';
import { alertAt } from '../../helpers/some-alerts.ts';

const frame = { width: 400, height: 300, legendHeight: 20, y: (price: number) => (price > 0 ? 300 - price : NaN) };
const at = (...prices: number[]) =>
  placedIn(
    prices.map((price) => readAlert(alertAt(price))),
    ({ rule }) => rule.price,
    frame,
  );
const shown = (...prices: number[]) =>
  labelsOf(at(...prices), frame, TARGET).map(({ y, placed }) => [y, placed.map(({ price }) => price)]);

test('a price that is not in the plot, or has no place there, has no line', () => {
  expect(at(100, 301, -1, 0, 300).map(({ price }) => price)).toEqual([300, 100]);
});

test('labels nearer than 44 px to the first one share one, and the next one counts from its own first', () => {
  expect(shown(200, 157, 156, 113)).toEqual([
    [100, [200, 157]],
    [144, [156, 113]],
  ]);
});

test('a label stays below the legend and inside of the plot, and those that meet there are one', () => {
  expect(shown(295)).toEqual([[35, [295]]]);
  expect(shown(2)).toEqual([[285, [2]]]);
  expect(shown(299, 250)).toEqual([[35, [299, 250]]]);
  expect(labelsOf(at(2), { ...frame, height: 40 }, TARGET)).toEqual([]);
});
