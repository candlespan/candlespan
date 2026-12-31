import { expect, test } from 'vitest';
import { firedSince } from '../../../src/alerts/news.ts';
import { readList } from '../../../src/alerts/read.ts';
import type { AlertRow } from '../../../src/alerts/types.ts';
import { alertAt } from '../../helpers/some-alerts.ts';

/** What is told after each of these lists. */
function told(...lists: AlertRow[][]) {
  const news = firedSince();
  return lists.map((alerts) => news(readList({ alerts }).alerts).map(({ id }) => id));
}
const at = (time: number) => ({ fired: { time, price: 1 } });

test('the first list has no news, and each alert is told once, also when an older list comes between', () => {
  expect(
    told(
      [alertAt(1), alertAt(2, at(5))],
      [alertAt(1, at(9)), alertAt(2, at(5))],
      [alertAt(1), alertAt(2)],
      [alertAt(1, at(9)), alertAt(2, at(5))],
    ),
  ).toEqual([[], ['at-1'], [], []]);
});

test('one that nobody saw waiting is news, but no old record that a server adds', () => {
  expect(told([], [alertAt(1, at(5))])).toEqual([[], ['at-1']]);
  expect(told([alertAt(1, at(5))], [alertAt(1, at(5)), alertAt(2, at(3)), alertAt(3, at(7))])).toEqual([[], ['at-3']]);
});

test('an alert that was seen waiting is told also when a later one was told before it', () => {
  expect(
    told([alertAt(1), alertAt(2)], [alertAt(1), alertAt(2, at(9))], [alertAt(1, at(5)), alertAt(2, at(9))]),
  ).toEqual([[], ['at-2'], ['at-1']]);
});

test('an old record is no news after the last one was deleted either, nor one from the same moment', () => {
  expect(told([alertAt(1, at(5))], [], [alertAt(2, at(3)), alertAt(3, at(5))])).toEqual([[], [], []]);
});

test('next to alerts that wait, one that nobody saw waiting is news too', () => {
  expect(told([alertAt(1)], [alertAt(1), alertAt(2, at(5))])).toEqual([[], ['at-2']]);
});

test('of several at once the last one that has fired is told last, whatever the order of the list', () => {
  const [one, two, three] = [alertAt(1), alertAt(2), alertAt(3)];
  expect(told([one, two, three], [alertAt(1, at(9)), alertAt(2, at(5)), alertAt(3, at(7))])).toEqual([
    [],
    ['at-2', 'at-3', 'at-1'],
  ]);
});
