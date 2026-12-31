import { once } from 'node:events';
import type { AddressInfo } from 'node:net';
import { afterEach, beforeEach, expect, test } from 'vitest';
import { scriptServer, scriptTable } from '../../../examples/script-server.ts';
import type { EarlierText, ScriptStorage, StoreAnswer, StoredScript } from '../../../src/scripts.ts';
import { stored } from '../../helpers/scripts/stored.ts';

const { signal } = new AbortController();
let signedIn: string | null = 'ann';
const server = () => scriptServer(scriptTable(), () => signedIn);
let running: ReturnType<typeof server>;
let address = '';
beforeEach(async () => {
  signedIn = 'ann';
  running = server().listen(0, '127.0.0.1');
  await once(running, 'listening');
  address = `http://127.0.0.1:${(running.address() as AddressInfo).port}`;
});
afterEach(() => void running.close());

/** The other half, as docs/script-editor.md has it. */
function storageOf(user: string): Required<Omit<ScriptStorage, 'watch' | 'onlyHere' | 'waiting'>> {
  async function ask<T>(method: string, path = '', script?: StoredScript): Promise<T> {
    const response = await fetch(`${address}/users/${user}/scripts${path}`, {
      method,
      ...(script && { body: JSON.stringify(script) }),
    });
    if (!response.ok) {
      throw new Error(`${response.status}`);
    }
    return (await response.json()) as T;
  }
  return {
    load: () => ask<StoredScript[]>('GET'),
    save: (script) => ask<StoreAnswer>('PUT', `/${script.id}`, script),
    remove: (id, versionId) => ask<StoreAnswer>('DELETE', `/${id}?version=${versionId}`),
    earlier: (id) => ask<EarlierText[]>('GET', `/${id}/history`),
  };
}
const first = stored({ id: 'script:a', version: 1, versionId: 'v1', basedOn: null, source: 'one' });
const second = { ...first, version: 2, versionId: 'v2', basedOn: 'v1', source: 'two' };

test('a script is stored, found, deleted and brought back, with its older texts', async () => {
  const ann = storageOf('ann');
  expect(await ann.save(first)).toBe('done');
  expect(await ann.save(second)).toBe('done');
  expect(await ann.load(signal)).toEqual([second]);
  expect(await ann.earlier(first.id, signal)).toEqual([
    { version: 2, at: expect.any(Number) as unknown, source: 'two' },
    { version: 1, at: expect.any(Number) as unknown, source: 'one' },
  ]);
  expect(await ann.remove(first.id, 'v2')).toBe('done');
  expect(await ann.load(signal)).toEqual([]);
  expect(await ann.remove(first.id, 'v2')).toBe('done');
  expect(await ann.save({ ...second, basedOn: null })).toBe('done');
  expect((await ann.earlier(first.id, signal)).map(({ version }) => version)).toEqual([2, 1]);
});

test('the texts of a deleted script go when another one is deleted', async () => {
  const [ann, bob] = [storageOf('ann'), storageOf('bob')];
  const other = { ...first, id: 'script:b' as const };
  const left = { ...first, id: 'script:c' as const };
  for (const script of [first, other, left]) {
    await ann.save(script);
  }
  signedIn = 'bob';
  await bob.save(first);
  await bob.remove(first.id, 'v1');
  signedIn = 'ann';
  await ann.remove(first.id, 'v1');
  // One that is not there any more, as of a second tab, is no other delete.
  await ann.remove('script:gone', 'v1');
  expect(await ann.earlier(first.id, signal)).toHaveLength(1);
  await ann.remove(other.id, 'v1');
  const count = async (storage: typeof ann, id: typeof first.id) => (await storage.earlier(id, signal)).length;
  expect([await count(ann, first.id), await count(ann, other.id), await count(ann, left.id)]).toEqual([0, 1, 1]);
  signedIn = 'bob';
  expect(await count(bob, first.id)).toBe(1);
});

test('of 20 saves over the same version one is stored, and the others get that one', async () => {
  const ann = storageOf('ann');
  await ann.save(first);
  const answers = await Promise.all(
    Array.from({ length: 20 }, (_, i) => ann.save({ ...second, versionId: `tab${i}`, source: `tab ${i}` })),
  );
  const [there] = (await ann.load(signal)) as StoredScript[];
  expect(answers.filter((answer) => answer === 'done')).toHaveLength(1);
  expect(answers.filter((answer) => answer !== 'done')).toEqual(Array(19).fill({ newer: there }));
  expect(await ann.save({ ...first, versionId: 'x' })).toEqual({ newer: there });
  expect(await ann.save({ ...second, id: 'script:gone' })).toEqual({ newer: null });
  expect(await ann.remove(first.id, 'v1')).toEqual({ newer: there });
});

test('nobody reaches the scripts of somebody else, and what is no script is refused', async () => {
  await storageOf('ann').save(first);
  signedIn = 'bob';
  const [ann, bob] = [storageOf('ann'), storageOf('bob')];
  await Promise.all(
    [ann.load(signal), ann.save(second), ann.remove(first.id, 'v1'), ann.earlier(first.id, signal)].map((ask) =>
      expect(ask).rejects.toThrow('403'),
    ),
  );
  // The same id is another script for another trader.
  expect(await bob.save({ ...first, source: 'of bob' })).toBe('done');
  signedIn = 'ann';
  expect(await ann.load(signal)).toEqual([first]);
  signedIn = null;
  await expect(ann.load(signal)).rejects.toThrow('403');
  signedIn = 'ann';
  await expect(ann.save({ ...first, author: 'The broker' })).rejects.toThrow('400');
  await expect(ann.save({ ...first, source: null })).rejects.toThrow('400');
  await expect(ann.save({ ...first, source: 'x'.repeat(3_000_000) })).rejects.toThrow();
  const put = (path: string, body: string) =>
    fetch(`${address}/users/ann/scripts/${path}`, { method: 'PUT', body }).then(({ status }) => status);
  expect(
    await Promise.all([
      put('other', JSON.stringify(first)),
      put('script:a', 'no'),
      put('%E0', '{}'),
      put('script:a', 'null'),
      put('a/b/c', '{}'),
    ]),
  ).toEqual([400, 400, 400, 400, 404]);
});
