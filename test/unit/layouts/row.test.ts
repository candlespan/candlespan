// Two states of one layout in one browser: what a tab found no room for, and what another tab has stored meanwhile.
import { expect, test } from 'vitest';
import { LayoutBook } from '../../../src/layouts/book.ts';
import { asSent, rowsTogether, sentOf, type Row } from '../../../src/layouts/row.ts';
import { earlierTogether } from '../../../src/layouts/rules.ts';
import type { StoredLayout } from '../../../src/layouts/types.ts';
import { browserHere } from '../../helpers/layouts-here.ts';

const layout = (name: string, height: number): StoredLayout => ({
  version: 1,
  name,
  charts: { main: { opens: { symbol: 'ACME', interval: '1h' }, settings: { volume: { height } } } },
});
const old = layout('Old', 1);
const before: Row = { id: 'a', rev: 1, value: old, at: 1 };

test('two changes since the same answer of the storage: both count, and it still has the old one', () => {
  const renamed = { ...before, value: layout('New', 1), base: old, at: 5 };
  const moved = { ...before, value: layout('Old', 2), base: old, at: 3 };
  const both = { ...before, value: layout('New', 2), base: old, at: 5 };
  expect(rowsTogether(before, renamed, moved)).toEqual(both);
  expect(rowsTogether(before, moved, renamed)).toEqual(both);
  // Of two names that of `mine` counts.
  const other = { ...renamed, value: layout('Other', 1) };
  expect(rowsTogether(before, renamed, other).value).toEqual(layout('New', 1));
  // And with an answer that only one of them has changed since there is nothing to send.
  expect(rowsTogether(before, before, before)).toEqual(before);
});

test('only one of them has a later answer of the storage: the change of the other one goes on top of it', () => {
  const heard = { ...before, rev: 2, value: layout('Old', 7), at: 4 };
  const renamed = { ...before, value: layout('New', 1), base: old, at: 5 };
  const both = { ...before, rev: 2, value: layout('New', 7), base: heard.value, at: 5 };
  expect(rowsTogether(before, heard, renamed)).toEqual(both);
  expect(rowsTogether(before, renamed, heard)).toEqual(both);
});

test('both have a later answer: the last one counts, with what the other one has changed since its own', () => {
  const second = { ...before, rev: 2, value: layout('New', 2), base: layout('Old', 2), at: 3 };
  const third = { ...before, rev: 3, value: layout('Old', 3), at: 2 };
  const both = { ...before, rev: 3, value: layout('New', 3), base: third.value, at: 3 };
  expect(rowsTogether(before, second, third)).toEqual(both);
  expect(rowsTogether(before, third, second)).toEqual(both);
  // The same answer in both: of two names that of `mine` counts.
  const other = { ...second, value: layout('Other', 2) };
  expect(rowsTogether(before, second, other).value).toEqual(second.value);
});

test('an answer from before the storage was set back to a backup counts no more once a later one is here', () => {
  const book = new LayoutBook(browserHere().tab().all, () => 1);
  const load = (rev: number, value: StoredLayout | null, asked = book.rows) =>
    book.takeAll([{ id: 'a', at: 1, rev, value }], asked);
  load(8, layout('Old', 1));
  const slow = book.rows;
  load(2, layout('Of the backup', 1));
  load(3, null);
  load(9, layout('Old', 9), slow);
  expect(book.row('a')).toMatchObject({ rev: 3, value: null });
  // One that was asked for since then counts.
  load(4, layout('New', 1));
  expect(book.row('a')).toMatchObject({ rev: 4, value: { name: 'New' } });
});

test('two that the storage never had: nothing says that it has one of them', () => {
  const [mine, theirs] = [2, 3].map((at) => ({ id: 'a', value: layout('Old', at), at })) as [Row, Row];
  expect(rowsTogether({ ...mine, value: old }, mine, theirs)).toEqual({ id: 'a', value: mine.value, at: 3 });
});

test('what was sent and has no answer stays known, as long as both speak of the same state of the storage', () => {
  const [mine, theirs] = [2, 3].map((height) => ({ ...before, sent: layout('Old', height) })) as [Row, Row];
  expect(sentOf(rowsTogether(before, mine, theirs))).toEqual([layout('Old', 2), layout('Old', 3)]);
  expect(sentOf(rowsTogether(before, mine, mine))).toEqual([layout('Old', 2)]);
  expect(sentOf(rowsTogether(before, mine, { ...before, rev: 2 }))).toEqual([]);
});

test('of what was sent the first one and the last four are remembered, each once and where it was sent last', () => {
  expect(asSent([])).toEqual({});
  expect(asSent([1])).toEqual({ sent: 1 });
  expect(asSent([1, 2, 1])).toEqual({ sent: 1, sentBefore: [2] });
  expect(asSent([1, 2, 3, 4, 5])).toEqual({ sent: 5, sentBefore: [1, 2, 3, 4] });
  expect(asSent([1, 2, 3, 4, 5, 6, 7])).toEqual({ sent: 7, sentBefore: [1, 4, 5, 6] });
});

test('one that goes to the earlier versions still does, and one that lacks what was there before only if both do', () => {
  const [keep, isGiven] = [
    { ...before, keep: true as const },
    { ...before, isGiven: true as const },
  ];
  for (const [mine, theirs] of [
    [keep, before],
    [before, keep],
    [keep, keep],
  ] as const) {
    expect(rowsTogether(before, mine, theirs)).toEqual(keep);
  }
  expect(rowsTogether(before, isGiven, isGiven)).toEqual(isGiven);
  expect(rowsTogether(before, isGiven, before)).toEqual(before);
  expect(rowsTogether(before, before, isGiven)).toEqual(before);
});

test('the earlier versions of two tabs: the seven newest, each time once', () => {
  const versions = (name: string, ...times: number[]) => times.map((at) => ({ at, value: layout(name, 1) }));
  expect(earlierTogether(versions('Mine', 8, 5, 2), versions('Theirs', 9, 5, 1))).toEqual([
    ...versions('Theirs', 9),
    ...versions('Mine', 8),
    ...versions('Theirs', 5),
    ...versions('Mine', 2),
    ...versions('Theirs', 1),
  ]);
  const all = earlierTogether(versions('Mine', 9, 7, 5, 3, 1), versions('Theirs', 8, 6, 4, 2));
  expect(all.map(({ at }) => at)).toEqual([9, 8, 7, 6, 5, 4, 3]);
});

test('an answer that was asked for before a request says nothing about what that has sent', () => {
  const book = new LayoutBook(browserHere().tab().all, () => 1);
  const { id, rev, at } = before as Required<Row>;
  book.take({ id, rev, value: old, at }, null);
  book.change(id, old, layout('New', 1));
  const [asked, sent] = [book.row(id)!, book.sending(book.row(id)!)];
  book.take({ id, rev, value: old, at }, asked);
  expect(sentOf(book.row(id)!)).toEqual([layout('New', 1)]);
  // Its own answer does: the storage has refused it.
  book.take({ id, rev, value: old, at }, sent);
  expect([sentOf(book.row(id)!), book.row(id)!.value]).toEqual([[], layout('New', 1)]);
});
