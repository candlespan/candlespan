import { expect, test } from 'vitest';
import { sectionsOf, symbolName, tickOf } from '../../../src/alerts/board.ts';
import { readList } from '../../../src/alerts/read.ts';
import { alertAt } from '../../helpers/some-alerts.ts';

test('the list goes by symbol and then from the highest price down, and what has fired has the last one first', () => {
  const at = (time: number) => ({ fired: { time, price: 1 } });
  const rows = [
    alertAt(1),
    alertAt(3),
    alertAt(2, { symbolId: 'AA' }),
    alertAt(9, { paused: true }),
    alertAt(5, at(1)),
    alertAt(4, at(7)),
    alertAt(8, { symbolId: 'MSFT' }),
  ];
  const { active, paused, fired } = sectionsOf(readList({ alerts: rows }).alerts);
  expect([active, paused, fired].map((all) => all.map(({ id }) => id))).toEqual([
    ['at-2', 'at-3', 'at-1', 'at-8'],
    ['at-9'],
    ['at-4', 'at-5'],
  ]);
});

test('the chart knows the name and the step of its own symbol, and the alert those of all others', () => {
  const board = { symbol: { id: 'AAPL', name: 'Apple', tickSize: 0.05 } };
  expect([symbolName('AAPL', board), symbolName('MSFT', board), symbolName('AAPL', { symbol: null })]).toEqual([
    'Apple',
    'MSFT',
    'AAPL',
  ]);
  expect([
    tickOf({ symbolId: 'AAPL', tickSize: 0.01 }, board),
    tickOf({ symbolId: 'MSFT', tickSize: 0.01 }, board),
    tickOf({ symbolId: 'AAPL', tickSize: 0.01 }, { symbol: null }),
  ]).toEqual([0.05, 0.01, 0.01]);
});
