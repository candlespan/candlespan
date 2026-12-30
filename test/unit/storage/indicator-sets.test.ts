import { expect, test } from 'vitest';
import type { SetBook } from '../../../src/indicators/sets/stored.ts';
import { setsIn } from '../../../src/storage/indicator-sets.ts';
import { memoryTable } from '../../helpers/storage/memory-table.ts';

const call = { signal: new AbortController().signal };
const bookOf = (...names: string[]): SetBook => ({
  version: 1,
  sets: names.map((name) => ({ id: `mine:${name}`, name, active: [{ id: 'sma' }] })),
  defaultId: null,
});
const EMPTY = { id: 'sets', rev: 0, at: 0, value: { version: 1, sets: [], defaultId: null } };

test('a change is stored only over the row that the trader has seen, and the other tabs hear only of what was stored', async () => {
  const table = memoryTable();
  const storage = setsIn('ann', table, () => 5);
  expect(await storage.load(call)).toEqual(EMPTY);
  const first = { id: 'sets', rev: 1, at: 5, value: bookOf('a') };
  // Of two tabs at the same moment one is first, and the other one gets what is there.
  const both = [
    storage.save({ id: 'sets', basedOn: 0, value: bookOf('a') }, call),
    setsIn('ann', table).save({ id: 'sets', basedOn: 0, value: bookOf('b') }, call),
  ];
  expect(await Promise.all(both)).toEqual([first, first]);
  // The same thing once more, after an answer that got lost.
  expect(await storage.save({ id: 'sets', basedOn: 1, value: bookOf('a') }, call)).toEqual(first);
  expect(await storage.save({ id: 'sets', basedOn: 7, value: bookOf('c') }, call)).toEqual(first);
  expect(table.tell.mock.calls).toEqual([['indicator-sets']]);
  expect(await storage.load(call)).toEqual(first);
});

test('after `removeLocalData` in another tab a change does not bring the sets back', async () => {
  const storage = setsIn('ann', memoryTable());
  expect(await storage.save({ id: 'sets', basedOn: 3, value: bookOf('a') }, call)).toEqual(EMPTY);
});

test.each([
  ['QuotaExceededError', 'There is no more space in this browser'],
  ['InvalidStateError', 'This browser does not let the page store anything'],
])('%s: the trader reads why', async (name, text) => {
  const storage = setsIn('ann', { ...memoryTable(), change: () => Promise.reject(new DOMException('no', name)) });
  const refused = { refused: { text } };
  expect([await storage.load(call), await storage.save({ id: 'sets', basedOn: 0, value: bookOf('a') }, call)]).toEqual([
    refused,
    refused,
  ]);
});
