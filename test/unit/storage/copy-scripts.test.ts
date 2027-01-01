import { expect, test, vi } from 'vitest';
import type { EarlierText, ScriptStorage, StoreAnswer, StoredScript } from '../../../src/scripts/types.ts';
import { copying } from '../../../src/storage/copy-scripts.ts';
import { scriptsIn } from '../../../src/storage/scripts.ts';
import { stored } from '../../helpers/scripts/stored.ts';
import { memoryStorage } from '../../helpers/storage/memory-storage.ts';
import { memoryTable } from '../../helpers/storage/memory-table.ts';
import { FakeClock } from '../../helpers/fake-clock.ts';

const script = (id: string, changes: Partial<StoredScript> = {}) =>
  stored({ id: `script:${id}`, version: 1, versionId: `${id}1`, basedOn: null, source: `${id} 1`, ...changes });
const namesOf = (list: unknown) => (list as StoredScript[]).map(({ versionId }) => versionId);

/** A server that does its duties, with all that was asked of it. */
function serverWith(...scripts: StoredScript[]) {
  const rows = new Map<string, StoredScript>(scripts.map((each) => [each.id, each]));
  const log: string[] = [];
  const write = (id: string, basedOn: string | null, next: StoredScript | null): StoreAnswer => {
    const now = rows.get(id) ?? null;
    if ((now?.versionId ?? null) !== basedOn) {
      return { newer: now };
    }
    if (next) {
      rows.set(id, next);
    } else {
      rows.delete(id);
    }
    return 'done';
  };
  const storage = {
    load: vi.fn<ScriptStorage['load']>(async () => [...rows.values()]),
    save: vi.fn<ScriptStorage['save']>(
      async (script) => (log.push(`save ${script.versionId}`), write(script.id, script.basedOn, script)),
    ),
    remove: async (id: string, versionId: string) => (log.push(`remove ${versionId}`), write(id, versionId, null)),
    earlier: async (id: string): Promise<EarlierText[]> => (
      log.push(`earlier ${id}`),
      [{ version: 2, at: 9, source: 'of the server' }]
    ),
  };
  return { rows, log, storage };
}

/** A browser that has had scripts before there was a server. */
async function browserWith(...scripts: StoredScript[]) {
  const table = memoryTable();
  const here = scriptsIn('ann', table, { local: memoryStorage, session: memoryStorage });
  for (const each of scripts) {
    expect(await here.storage.save(each)).toBe('done');
  }
  const own = async () => namesOf(await here.storage.load(new AbortController().signal));
  /** A page, or a tab. */
  const page = (there: ScriptStorage, clock = new FakeClock()) => {
    const storage = copying({ here, table, there, clock });
    let request = new AbortController();
    /** As `scripts()` does it. */
    const load = () => {
      request.abort();
      request = new AbortController();
      return storage.load(request.signal);
    };
    const news = vi.fn<() => void>(() => void load());
    const leave = storage.watch!(news);
    return { storage, load, news, clock, close: () => (leave(), request.abort()) };
  };
  return { here, own, page };
}

const [a, b, c] = [script('a'), script('b'), script('c')];

test('the list has those of the browser at once, each is copied one time, and the browser keeps its own', async () => {
  const server = serverWith(c);
  const browser = await browserWith(a, b);
  const { storage, load, news } = browser.page(server.storage);
  expect(namesOf(await load())).toEqual(['c1', 'a1', 'b1']);
  expect(storage.waiting!()).toEqual({ ids: [a.id, b.id], problem: null });
  await vi.waitFor(() => expect(storage.waiting!().ids).toEqual([]));
  await vi.waitFor(() => expect(news).toHaveBeenCalledTimes(1));
  expect([...server.rows.keys()].sort()).toEqual([a.id, b.id, c.id]);
  expect(server.rows.get(a.id)).toEqual({ ...a, basedOn: null });
  expect(await browser.own()).toEqual(['a1', 'b1']);

  const next = browser.page(server.storage);
  expect(namesOf(await next.load()).sort()).toEqual(['a1', 'b1', 'c1']);
  expect(server.log).toEqual(['save a1', 'save b1']);
});

test('one that the server has in another version stays as it is there', async () => {
  const theirs = script('a', { version: 5, versionId: 'a5', basedOn: 'a4' });
  const server = serverWith(theirs);
  const browser = await browserWith(a);
  const { load } = browser.page(server.storage);
  expect(namesOf(await load())).toEqual(['a5']);
  expect([server.log, [...server.rows.values()], await browser.own()]).toEqual([[], [theirs], ['a1']]);
});

test('one that came between the list and the copy too: it is not written over, and a save asks the trader', async () => {
  const theirs = script('a', { version: 5, versionId: 'a5', basedOn: 'a4' });
  const server = serverWith();
  const { storage, load } = (await browserWith(a)).page(server.storage);
  server.storage.load.mockImplementationOnce(async () => (server.rows.set(a.id, theirs), []));
  await load();
  expect(await storage.save(script('a', { version: 2, versionId: 'a2', basedOn: 'a1' }))).toEqual({ newer: theirs });
  expect([...server.rows.values()]).toEqual([theirs]);
});

test('deleted on the server by another device: it does not come back from here', async () => {
  const server = serverWith();
  const browser = await browserWith(a);
  const first = browser.page(server.storage);
  await first.load();
  await vi.waitFor(() => expect(first.news).toHaveBeenCalled());
  await vi.waitFor(() => expect(server.storage.load).toHaveBeenCalledTimes(2));
  await first.load();
  server.rows.clear();
  expect(await browser.page(server.storage).load()).toEqual([]);
  expect(server.log).toEqual(['save a1']);
});

test('deleted by the trader: there and here, and "Undo" brings it to the server', async () => {
  const server = serverWith();
  const browser = await browserWith(a);
  const { storage, load, news } = browser.page(server.storage);
  await load();
  await vi.waitFor(() => expect(news).toHaveBeenCalled());
  expect(await storage.remove!(a.id, 'a1')).toBe('done');
  expect([server.rows.size, await browser.own(), await load()]).toEqual([0, [], []]);
  expect(await storage.save(a)).toBe('done');
  expect(namesOf(await load())).toEqual(['a1']);
});

test('one that is refused holds up no other. It stays in the list with the reason, is not asked for again and again, and is tried with a save', async () => {
  const server = serverWith();
  const browser = await browserWith(a, b);
  const refused = { refused: { text: 'You can have {count} scripts', values: { count: 1 } } };
  const { save } = server.storage;
  const real = save.getMockImplementation()!;
  save.mockImplementation(async (script) => (script.id === a.id ? refused : real(script)));
  const { storage, load, news } = browser.page(server.storage);
  await load();
  await vi.waitFor(() => expect(storage.waiting!()).toEqual({ ids: [a.id], problem: refused.refused }));
  await vi.waitFor(() => expect(news).toHaveBeenCalled());
  await new Promise((done) => setTimeout(done));
  expect([news.mock.calls.length, save.mock.calls.length, server.storage.load.mock.calls.length]).toEqual([1, 2, 2]);
  expect(await storage.save(script('a', { version: 2, versionId: 'a2', basedOn: 'a1' }))).toEqual(refused);
  expect(await storage.earlier!(a.id, new AbortController().signal)).toMatchObject([{ source: 'a 1' }]);
  expect(server.log).not.toContain(`earlier ${a.id}`);

  save.mockImplementation(real);
  expect(await storage.save(script('a', { version: 2, versionId: 'a2', basedOn: 'a1', source: 'a 2' }))).toBe('done');
  expect(server.log).toEqual(['save b1', 'save a1', 'save a2']);
  // The older text of the browser stands below those of the server.
  expect((await storage.earlier!(a.id, new AbortController().signal)).map(({ source }) => source)).toEqual([
    'of the server',
    'a 1',
  ]);
});

test('a server that says nothing about a save has not saved it, and the next one is copied all the same', async () => {
  const server = serverWith();
  const { storage, load, news } = (await browserWith(a, b)).page(server.storage);
  server.storage.save.mockResolvedValueOnce(undefined as unknown as StoreAnswer);
  await load();
  await vi.waitFor(() => expect(news).toHaveBeenCalled());
  expect(storage.waiting!()).toEqual({ ids: [a.id], problem: { text: 'The server did not answer' } });
  expect([...server.rows.keys()]).toEqual([b.id]);
});

test('deleted before the server has it: only here, and nothing is asked of the server', async () => {
  const server = serverWith();
  server.storage.save.mockImplementation(async () => Promise.reject(new Error('offline')));
  const browser = await browserWith(a);
  const { storage, load } = browser.page(server.storage);
  await load();
  expect(await storage.remove!(a.id, 'a1')).toBe('done');
  expect([await browser.own(), server.log, storage.waiting!().ids]).toEqual([[], [], []]);
});

test('deleted while another one is on its way: it is not sent any more', async () => {
  const server = serverWith();
  let answer = (_: StoreAnswer) => {};
  server.storage.save.mockImplementationOnce(() => new Promise((done) => (answer = done)));
  const { storage, load, news } = (await browserWith(a, b)).page(server.storage);
  await load();
  await vi.waitFor(() => expect(server.storage.save).toHaveBeenCalledTimes(1));
  expect(await storage.remove!(b.id, 'b1')).toBe('done');
  answer('done');
  await vi.waitFor(() => expect(news).toHaveBeenCalled());
  expect(server.storage.save.mock.calls.map(([{ id }]) => id)).toEqual([a.id]);
});

test('no answer ends after a minute, and two tabs that copy at once make one script', async () => {
  const server = serverWith();
  const browser = await browserWith(a);
  const real = server.storage.save.getMockImplementation()!;
  server.storage.save.mockImplementationOnce(() => new Promise(() => {}));
  const [slow, other] = [browser.page(server.storage), browser.page(server.storage)];
  await slow.load();
  await vi.waitFor(() => expect(server.storage.save).toHaveBeenCalledTimes(1));
  slow.clock.advance(60_000);
  await vi.waitFor(() => expect(slow.storage.waiting!().problem).toEqual({ text: 'The server did not answer' }));
  server.storage.save.mockImplementation(real);
  await Promise.all([slow.load(), other.load()]);
  await vi.waitFor(() => expect([...slow.storage.waiting!().ids, ...other.storage.waiting!().ids]).toEqual([]));
  expect([...server.rows.values()]).toEqual([a]);
});

test('after a sign out nothing more is sent, and a list that did not arrive says so', async () => {
  const server = serverWith();
  const { storage, load, close, news } = (await browserWith(a, b)).page(server.storage);
  let answer = (_: StoreAnswer) => {};
  server.storage.save.mockImplementationOnce(() => new Promise((done) => (answer = done)));
  await load();
  await vi.waitFor(() => expect(server.storage.save).toHaveBeenCalledTimes(1));
  close();
  answer('done');
  await new Promise((done) => setTimeout(done));
  expect([server.storage.save.mock.calls.length, news.mock.calls.length]).toEqual([1, 0]);
  const refused = { refused: { text: 'Not now' } };
  server.storage.load.mockResolvedValueOnce(refused);
  expect(await storage.load(new AbortController().signal)).toBe(refused);
});

test('a server that cannot delete and has no older texts: the editor offers neither', async () => {
  const { load, save } = serverWith().storage;
  const { storage } = (await browserWith()).page({ load, save });
  expect([storage.remove, storage.earlier]).toEqual([undefined, undefined]);
});

test('a server that does not delete: the browser keeps its own too. What is gone there already goes here', async () => {
  const server = serverWith();
  const browser = await browserWith(a);
  const { storage, load, news } = browser.page(server.storage);
  await load();
  await vi.waitFor(() => expect(news).toHaveBeenCalled());
  const { remove } = server.storage;
  const refused = { refused: { text: 'Not now' } };
  server.storage.remove = async () => refused;
  expect([await storage.remove!(a.id, 'a1'), await browser.own()]).toEqual([refused, ['a1']]);
  const theirs = script('a', { version: 2, versionId: 'a2', basedOn: 'a1' });
  server.storage.remove = remove;
  server.rows.set(a.id, theirs);
  expect([await storage.remove!(a.id, 'a1'), await browser.own()]).toEqual([{ newer: theirs }, ['a1']]);
  server.rows.clear();
  expect([await storage.remove!(a.id, 'a1'), await browser.own()]).toEqual([{ newer: null }, []]);
});

test('the answer to a copy got lost: the next save finds it there and goes on from it', async () => {
  const server = serverWith();
  const { storage, load, news } = (await browserWith(a)).page(server.storage);
  const real = server.storage.save.getMockImplementation()!;
  server.storage.save.mockImplementationOnce(
    async (script) => (await real(script), Promise.reject(new Error('offline'))),
  );
  await load();
  // No list since then: that one would have it.
  server.storage.load.mockResolvedValue({ refused: { text: 'Not now' } });
  await vi.waitFor(() => expect(news).toHaveBeenCalled());
  const next = script('a', { version: 2, versionId: 'a2', basedOn: 'a1' });
  expect(await storage.save(next)).toBe('done');
  expect([...server.rows.values()]).toEqual([next]);
});

test('a text that the server has too stands once among the older ones', async () => {
  const server = serverWith();
  const { storage, load, news } = (await browserWith(a)).page(server.storage);
  await load();
  await vi.waitFor(() => expect(news).toHaveBeenCalled());
  server.storage.earlier = async () => [{ version: 1, at: 9, source: 'a 1' }];
  expect(await storage.earlier!(a.id, new AbortController().signal)).toEqual([{ version: 1, at: 9, source: 'a 1' }]);
});
