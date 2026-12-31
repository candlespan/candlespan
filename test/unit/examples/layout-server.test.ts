import { once } from 'node:events';
import type { AddressInfo } from 'node:net';
import { afterEach, beforeEach, expect, test } from 'vitest';
import { layoutServer, layoutTable } from '../../../examples/layout-server.ts';
import type { LayoutAnswer, LayoutChange, LayoutRow, LayoutStorage } from '../../../src/layouts.ts';
import { browserHere, heightOf, pageOf, volume } from '../../helpers/layouts-here.ts';

const HOUR = 3_600_000;
let signedIn: string | null = 'ann';
let table: ReturnType<typeof layoutTable>;
let running: ReturnType<typeof layoutServer>;
let address = '';
beforeEach(async () => {
  signedIn = 'ann';
  table = layoutTable();
  running = layoutServer(table, () => signedIn).listen(0, '127.0.0.1');
  await once(running, 'listening');
  address = `http://127.0.0.1:${(running.address() as AddressInfo).port}`;
});
afterEach(() => void running.close());

/** The other half, as docs/layouts.md has it. */
function storageOf(user: string): Required<Omit<LayoutStorage, 'watch'>> {
  async function ask<T>(path = '', init?: RequestInit): Promise<T> {
    const response = await fetch(`${address}/users/${user}/layouts${path}`, init);
    if (!response.ok) {
      throw new Error(`${response.status}`);
    }
    return (await response.json()) as T;
  }
  return {
    load: ({ signal }) => ask<LayoutRow[]>('', { signal }),
    save: (changes, { signal, leaving }) =>
      ask<LayoutAnswer[]>('', { method: 'PATCH', body: JSON.stringify(changes), signal, keepalive: leaving }),
    earlier: (id, { signal }) => ask(`/${id}/earlier`, { signal }),
  };
}
const call = { signal: new AbortController().signal, leaving: false };
const layout = (name: string) => ({ version: 1 as const, name, charts: {} });
const first: LayoutChange = { id: 'a', basedOn: 0, value: layout('A') };

test('two devices with the real store: one begins with what the other has made, and both changes stay', async () => {
  const desk = pageOf(browserHere().tab(), undefined, storageOf('ann'));
  await desk.store.ready();
  desk.chart('main').set(volume(0.4));
  expect(await desk.store.flush()).toBe(0);
  const phone = pageOf(browserHere().tab(), undefined, storageOf('ann'));
  await phone.store.ready();
  const main = phone.chart('main');
  expect(heightOf(main)).toBe(0.4);
  main.set({ layout: { levels: { width: 5 } } });
  desk.chart('other').set(volume(0.1));
  expect([await phone.store.flush(), await desk.store.flush()]).toEqual([0, 0]);
  expect((table.load('ann')[0]!.value as any).charts).toMatchObject({
    main: { settings: { volume: { height: 0.4 }, levels: { width: 5 } } },
    other: { settings: { volume: { height: 0.1 } } },
  });
  for (const { store, errors } of [desk, phone]) {
    store.destroy();
    expect(errors).toEqual([]);
  }
});

test('of 20 saves over the same one a single one is stored, and the others get that one', async () => {
  const ann = storageOf('ann');
  await ann.save([first], call);
  const answers = (await Promise.all(
    Array.from({ length: 20 }, (_, i) => ann.save([{ id: 'a', basedOn: 1, value: layout(`tab ${i}`) }], call)),
  )) as LayoutRow[][];
  const [there] = (await ann.load(call)) as LayoutRow[];
  expect(there!.rev).toBe(2);
  expect(answers).toEqual(Array(20).fill([there]));
});

test('a layout that is too large is refused alone: the trader reads why, and the others are stored', async () => {
  const { store, errors } = pageOf(browserHere().tab(), undefined, storageOf('ann'));
  await store.ready();
  store.create('large');
  store.setPage('x'.repeat(5_000_000));
  for (const name of ['one', 'two']) {
    store.create(name, 'page');
    store.setPage('x'.repeat(4_000_000)); // together they are above the limit of one
  }
  expect(await store.flush()).toBe(1);
  expect(store.state.problem).toEqual({ text: 'This layout is too large. Delete some of its drawings' });
  const names = table.load('ann').map(({ value }) => (value as { name: string }).name);
  expect(names.sort()).toEqual(['one', 'two']); // by their ids, which are random
  store.destroy();
  expect(errors).toEqual([]);
});

test('earlier versions, and a removed layout is gone after 30 days', () => {
  table.save('ann', [first], 0);
  table.save('ann', [{ id: 'a', basedOn: 1, value: layout('B') }], 5 * HOUR);
  expect(table.earlier('ann', 'a')).toEqual([{ at: 0, value: layout('A') }]);
  table.save('ann', [{ id: 'a', basedOn: 2, value: null }], 6 * HOUR);
  expect(table.load('ann')).toEqual([{ id: 'a', rev: 3, value: null, at: 6 * HOUR }]);
  table.save('ann', [{ ...first, id: 'b' }], 40 * 24 * HOUR);
  expect([table.load('ann').map(({ id }) => id), table.earlier('ann', 'a')]).toEqual([['b'], []]);
});

test('at the limit there is room again once a layout is deleted, and "Undo" of that does not get around the limit', () => {
  const save = (id: string, basedOn: number, value: LayoutChange['value']) =>
    table.save('ann', [{ id, basedOn, value }], 0)[0]!;
  const many = Array.from({ length: 500 }, (_, i) => ({ ...first, id: `n${i}` }));
  table.save('ann', many, 0);
  const full = { refused: { text: 'You have too many layouts. Delete one first' } };
  expect(save('new', 0, layout('New'))).toEqual({ id: 'new', ...full });
  expect(save('n0', 1, layout('Changed'))).toMatchObject({ rev: 2 });
  expect(save('n0', 2, null)).toMatchObject({ rev: 3 });
  expect(save('new', 0, layout('New'))).toMatchObject({ rev: 1 });
  expect(save('n0', 3, layout('Undone'))).toEqual({ id: 'n0', ...full });
  expect(save('n1', 1, null)).toMatchObject({ rev: 2 });
  expect(save('n0', 3, layout('Undone'))).toMatchObject({ rev: 4 });
  // Together, whichever comes first.
  const both = [
    { id: 'both', basedOn: 0, value: layout('Both') },
    { id: 'n2', basedOn: 1, value: null },
  ];
  expect(table.save('ann', both, 0)).toMatchObject([
    { id: 'both', rev: 1 },
    { id: 'n2', rev: 2 },
  ]);
});

test('nobody reaches the layouts of somebody else, and what is no change is refused', async () => {
  const ann = storageOf('ann');
  await ann.save([first], call);
  signedIn = 'bob';
  await Promise.all(
    [ann.load(call), ann.save([first], call), ann.earlier('a', call)].map((ask) => expect(ask).rejects.toThrow('403')),
  );
  expect(await storageOf('bob').load(call)).toEqual([]);
  signedIn = null;
  await expect(ann.load(call)).rejects.toThrow('403');
  signedIn = 'ann';
  const patch = (body: string, path = '') =>
    fetch(`${address}/users/ann/layouts${path}`, { method: 'PATCH', body }).then(({ status }) => status);
  const wrong = [
    'no',
    '{}',
    '[null]',
    '[{}]',
    ...[{ id: '' }, { id: 5 }, { basedOn: -1 }, { basedOn: 1.5 }, { value: 'text' }, { value: undefined }].map((part) =>
      JSON.stringify([{ ...first, ...part }]),
    ),
  ];
  expect(await Promise.all(wrong.map((body) => patch(body)))).toEqual(wrong.map(() => 400));
  expect(await Promise.all([patch('[]', '/a'), patch('[]', '/%E0'), patch('[]')])).toEqual([404, 400, 200]);
  await expect(ann.save([{ ...first, value: { ...layout('x'.repeat(21_000_000)) } }], call)).rejects.toThrow();
  const many = Array.from({ length: 500 }, (_, i) => ({ ...first, id: `n${i}` }));
  expect(((await ann.save(many, call)) as LayoutAnswer[]).at(-1)).toEqual({
    id: 'n499',
    refused: { text: 'You have too many layouts. Delete one first' },
  });
});
