import { expect, test } from 'vitest';
import { scriptsIn } from '../../../src/storage/scripts.ts';
import type { LocalTable } from '../../../src/storage/table.ts';
import { stored } from '../../helpers/scripts/stored.ts';
import { memoryStorage } from '../../helpers/storage/memory-storage.ts';
import { memoryTable } from '../../helpers/storage/memory-table.ts';

const session = memoryStorage();
const inMemory = (table: LocalTable, now?: () => number) =>
  scriptsIn('ann', table, { local: memoryStorage, session: () => session }, now).storage;
const signal = new AbortController().signal;
const first = stored({ version: 1, versionId: 'v1', basedOn: null });
const second = stored({ version: 2, versionId: 'v2', basedOn: 'v1' });

test('a script is stored, and the next version only over the one that it was made from', async () => {
  const table = memoryTable();
  const storage = inMemory(table);
  expect(await storage.save(second)).toEqual({ newer: null });
  expect(await storage.save(first)).toBe('done');
  expect(await storage.save(first)).toEqual({ newer: first });
  expect(await storage.save(second)).toBe('done');
  expect(await storage.load(signal)).toEqual([second]);
  // The other tabs hear only of what was stored.
  expect(table.tell.mock.calls).toEqual([['script'], ['script']]);
});

test('a script is deleted only in the version that the page has seen, and can be stored again', async () => {
  const table = memoryTable();
  const storage = inMemory(table);
  await storage.save(first);
  expect(await storage.remove(first.id, 'v0')).toEqual({ newer: first });
  expect(await storage.remove(first.id, 'v1')).toBe('done');
  expect([await storage.load(signal), await storage.remove(first.id, 'v1')]).toEqual([[], { newer: null }]);
  expect(await storage.save(first)).toBe('done');
  expect(table.tell).toHaveBeenCalledTimes(3);
});

test('two tabs save at the same moment: one of them, and the other one gets what is there', async () => {
  const table = memoryTable();
  await inMemory(table).save(first);
  const theirs = { ...second, versionId: 'w2' };
  expect(await Promise.all([inMemory(table).save(second), inMemory(table).save(theirs)])).toEqual([
    'done',
    { newer: second },
  ]);
});

test.each([
  ['QuotaExceededError', 'There is no more space in this browser'],
  ['InvalidStateError', 'This browser does not let the page store anything'],
])('%s: the trader reads why', async (name, text) => {
  const table = { ...memoryTable(), change: () => Promise.reject(new DOMException('no', name)) };
  const storage = inMemory(table);
  expect([await storage.save(first), await storage.load(signal)]).toEqual([
    { refused: { text } },
    { refused: { text } },
  ]);
});

test('the note over a crash lies in this tab, by trader', () => {
  const { crashNote } = scriptsIn('ann', memoryTable(), { local: memoryStorage, session: () => session });
  crashNote.write('["v1"]');
  expect([crashNote.read(), session.getItem('candlespan/ann/crash')]).toEqual(['["v1"]', '["v1"]']);
  crashNote.write(null);
  expect([crashNote.read(), session.length]).toEqual([null, 0]);
});

test('an empty id throws', () => {
  expect(() => scriptsIn('')).toThrow(TypeError);
});

test('each text that was saved stays with its time, and the same text again takes no place', async () => {
  let time = 1000;
  const storage = inMemory(memoryTable(), () => time++);
  const save = (version: number, source: string) =>
    storage.save(
      stored({ version, versionId: `v${version}`, basedOn: version > 1 ? `v${version - 1}` : null, source }),
    );
  for (const [i, source] of ['a', 'b', 'b', 'c'].entries()) {
    await save(i + 1, source);
  }
  // A save that another tab was faster than leaves nothing.
  await save(3, 'late');
  expect(await storage.earlier(first.id, signal)).toEqual([
    { version: 1, at: 1000, source: 'a' },
    { version: 2, at: 1001, source: 'b' },
    { version: 4, at: 1002, source: 'c' },
  ]);
  expect(await storage.earlier('script:other', signal)).toEqual([]);
});

test('a script that was deleted keeps its texts for "Undo", until another one is deleted', async () => {
  const storage = inMemory(memoryTable());
  const other = stored({ id: 'script:b', version: 1, versionId: 'w1', basedOn: null });
  await storage.save(first);
  await storage.save(other);
  await storage.remove(first.id, 'v1');
  expect(await storage.earlier(first.id, signal)).toHaveLength(1);
  await storage.save(first);
  expect(await storage.earlier(first.id, signal)).toHaveLength(1);
  await storage.remove(first.id, 'v1');
  await storage.remove(other.id, 'w1');
  expect([await storage.earlier(first.id, signal), (await storage.earlier(other.id, signal)).length]).toEqual([[], 1]);
});

test('of 25 texts the newest 21 stay, in the order of their versions, and a script without a text adds none', async () => {
  const storage = inMemory(memoryTable(), () => Date.UTC(2026, 0, 5, 12));
  const save = (version: number, source: string | null) =>
    storage.save(
      stored({ version, versionId: `v${version}`, basedOn: version > 1 ? `v${version - 1}` : null, source }),
    );
  for (let version = 1; version <= 25; version++) {
    await save(version, `text ${version}`);
  }
  await save(26, null);
  expect((await storage.earlier(first.id, signal)).map(({ version }) => version)).toEqual(
    Array.from({ length: 21 }, (_, i) => i + 5),
  );
});
