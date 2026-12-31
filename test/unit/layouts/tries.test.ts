// When the storage of a broker is asked, how often, and what happens to answers that nobody wants any more.
import { expect, test } from 'vitest';
import type { LayoutCall, LayoutRow, LayoutStorage } from '../../../src/layouts/types.ts';
import {
  browserHere,
  device,
  heightOf,
  layoutServer,
  pageOf,
  settled,
  stored,
  volume,
} from '../../helpers/layouts-here.ts';
import { FakeClock } from '../../helpers/fake-clock.ts';

const offline = async () => {
  throw new Error('offline');
};
/** A storage that counts how often it is asked. */
function counted(storage: LayoutStorage) {
  const asked = { loads: 0, saves: 0 };
  return {
    asked,
    storage: {
      ...storage,
      load: (call) => (asked.loads++, storage.load(call)),
      save: (changes, call) => (asked.saves++, storage.save(changes, call)),
    } satisfies LayoutStorage as LayoutStorage,
  };
}
/** A tab whose trader can hide it. */
function hideable(browser = browserHere()) {
  let seen = (_: boolean) => {};
  return {
    here: {
      ...browser.tab(),
      page: {
        watch: (hears: typeof seen) => ((seen = hears), () => void (seen = () => {})),
        whenFree: (run: () => void) => run(),
      },
    },
    seen: (isSeen: boolean) => seen(isSeen),
  };
}

test('without a connection it waits twice as long each time, half a minute at most, and a change does not hurry it', async () => {
  const { asked, storage } = counted({ ...layoutServer().storage, load: offline });
  const page = device(layoutServer(), browserHere(), storage);
  const main = page.chart('main');
  const at: number[] = [];
  let last = 1;
  for (let second = 1; second <= 100; second++) {
    main.set(volume(second / 100));
    await page.after(1000);
    if (asked.loads > last) {
      at.push(second);
    }
    last = asked.loads;
  }
  expect(at).toEqual([1, 3, 7, 15, 31, 61, 91]);
  expect(page.errors).toHaveLength(1);
});

test('a server that gives the layouts and takes none is not asked every second either, and it is told once', async () => {
  const server = layoutServer();
  const { asked, storage } = counted({ ...server.storage, save: offline });
  const page = device(server, browserHere(), storage);
  await settled();
  page.chart('main').set(volume(0.4));
  await page.after(60_000);
  expect(page.store.state).toMatchObject({ saving: 'waiting' });
  expect(asked.saves).toBe(6);
  expect(page.errors).toHaveLength(1);
});

test('someone who never stops changing has it saved after five seconds all the same', async () => {
  const server = layoutServer();
  const page = device(server);
  await page.after(20_000);
  const main = page.chart('main');
  for (let i = 1; i <= 7; i++) {
    main.set(volume(i / 10));
    await page.after(800);
  }
  expect(server.on.saves).toBe(1);
  expect(heightOf(main)).toBe(0.7);
});

test('what is taken back before it was sent is not sent at all', async () => {
  const server = layoutServer();
  const page = device(server);
  await settled();
  const main = page.chart('main');
  main.set(volume(0.4));
  await page.after(1000);
  main.set(volume(0.2));
  main.set(volume(0.4));
  expect(page.store.state.saving).toBe('saved');
  // Also a layout that was made and deleted meanwhile.
  page.store.remove(page.store.create('For a second'));
  expect(page.store.state.saving).toBe('saved');
  await page.after(5000);
  expect([server.on.saves, server.rows.size]).toEqual([1, 1]);
});

test('an answer that takes too long: the call is stopped, and the broker reads why', async () => {
  const server = layoutServer();
  const calls: LayoutCall[] = [];
  const page = device(server, browserHere(), {
    ...server.storage,
    load: (call) => (calls.push(call), new Promise(() => {})),
  });
  await page.after(14_000);
  expect(calls.map(({ signal, leaving }) => [signal.aborted, leaving])).toEqual([[false, false]]);
  await page.after(1000);
  expect(calls[0]!.signal.aborted).toBe(true);
  expect(String(page.errors[0])).toBe('Error: layouts: the storage did not answer within 15 s');
});

test('a refusal of a server that writes null for the values it does not have is read by the trader', async () => {
  const server = layoutServer();
  const refused = { text: 'Sign in', values: null };
  const page = device(server, browserHere(), { ...server.storage, save: async () => ({ refused }) as never });
  await page.after(1000);
  page.chart('main').set(volume(0.4));
  await page.after(2000);
  expect([page.store.state.problem?.text, page.errors]).toEqual(['Sign in', []]);
});

test('a row of a server that writes null for the refusal it does not have is saved', async () => {
  const server = layoutServer();
  const page = device(server, browserHere(), {
    ...server.storage,
    save: async (changes, call) =>
      ((await server.storage.save(changes, call)) as readonly object[]).map((each) => ({
        ...each,
        refused: null,
      })) as never,
  });
  await page.after(1000);
  page.chart('main').set(volume(0.4));
  await page.after(2000);
  expect([page.store.state, page.errors]).toMatchObject([{ saving: 'saved', problem: null }, []]);
});

test('answers to a save that make no sense: it stays here, waits, and the broker reads what is wrong', async () => {
  const row = { id: 'a', rev: 1, at: 1, value: null };
  const list =
    'TypeError: layouts: the storage has to answer with a list of { id, rev, value, at }, or { refused: { text } }';
  for (const [wrong, told] of [
    [undefined, list],
    [{}, list],
    [[null], list],
    [[{ ...row, id: '' }], list],
    [[{ ...row, rev: '1' }], list],
    [[{ ...row, at: undefined }], list],
    [[{ id: 'a', refused: 'no' }], list],
    [[{ id: 'a', refused: {} }], list],
    [[{ ...row, refused: 'no' }], list],
    [{ refused: 'Sign in' }, list],
    [{ refused: { text: 'Sign in', values: 'you' } }, list],
    [[row], 'TypeError: layouts: the storage has no answer for "'],
    [[], 'TypeError: layouts: the storage has no answer for "'],
  ] as const) {
    const server = layoutServer();
    const page = device(server, browserHere(), { ...server.storage, save: async () => wrong as any });
    await settled();
    const main = page.chart('main');
    main.set(volume(0.4));
    await page.after(1000);
    expect([page.store.state.saving, heightOf(main), page.names()], JSON.stringify(wrong)).toEqual([
      'waiting',
      0.4,
      [null],
    ]);
    expect(String(page.errors[0]), JSON.stringify(wrong)).toContain(told);
  }
});

test('a server that refuses everything gives the reason, which is no error of the page', async () => {
  const server = layoutServer();
  const refused = { text: 'Sign in again' };
  let isOut = true;
  const page = device(server, browserHere(), {
    ...server.storage,
    load: async (call) => (isOut ? { refused } : server.storage.load(call)),
  });
  page.chart('main').set(volume(0.4));
  await page.after(500);
  expect(page.store.state).toMatchObject({ loading: 'not-loaded', saving: 'waiting', problem: refused });
  isOut = false;
  await page.after(3000);
  expect(page.store.state).toMatchObject({ loading: 'loaded', saving: 'saved', problem: null });
  expect(page.errors).toEqual([]);
});

test('a refused layout is sent again when the server has something new, and then the reason goes', async () => {
  const server = layoutServer();
  const refused = { text: 'You have too many layouts' };
  let isFull = true;
  const page = device(server, browserHere(), {
    ...server.storage,
    save: async (changes, call) =>
      isFull ? changes.map(({ id }) => ({ id, refused })) : server.storage.save(changes, call),
  });
  await settled();
  const main = page.chart('main');
  main.set(volume(0.4));
  await page.after(1000);
  expect(page.store.state.problem).toEqual(refused);
  isFull = false;
  // The trader pays for more.
  server.tell();
  await settled();
  expect([page.store.state.problem, page.store.state.saving, stored(server)]).toEqual([
    null,
    'saved',
    [volume(0.4).layout],
  ]);
  // Or changes what was refused.
  isFull = true;
  main.set(volume(0.5));
  await page.after(1000);
  expect(page.store.state.problem).toEqual(refused);
  isFull = false;
  main.set(volume(0.6));
  await page.after(1000);
  expect([page.store.state.problem, page.store.state.saving, stored(server)]).toEqual([
    null,
    'saved',
    [volume(0.6).layout],
  ]);
});

test('a page that is hidden sends only what is new, and what is taken back after that stays taken back', async () => {
  const server = layoutServer();
  const { asked, storage } = counted(server.storage);
  const tab = hideable();
  const timers = new FakeClock();
  const page = pageOf(tab.here, { now: 1 }, storage, timers);
  await settled();
  const main = page.chart('main');
  main.set(volume(0.2));
  await page.store.flush();
  tab.seen(false);
  await settled();
  expect(asked.saves).toBe(1);
  main.set(volume(0.4));
  tab.seen(false);
  await settled();
  expect(stored(server)).toEqual([volume(0.4).layout]);
  main.set(volume(0.2));
  expect(page.store.state.saving).toBe('saving');
  tab.seen(true);
  await settled();
  expect([stored(server), heightOf(main)]).toEqual([[volume(0.2).layout], 0.2]);
});

test('a new device that is closed before the first answer: what its trader has set is not lost', async () => {
  const server = layoutServer();
  const [browser, tab] = [browserHere(), { here: null as any, seen: (_: boolean) => {} }];
  Object.assign(tab, hideable(browser));
  const page = pageOf(tab.here, { now: 1 }, { ...server.storage, load: () => new Promise(() => {}) }, new FakeClock());
  page.chart('main').set(volume(0.4));
  expect(page.store.state.layouts).toEqual([]);
  tab.seen(false);
  await settled();
  expect(stored(server)).toEqual([volume(0.4).layout]);
  expect(heightOf(pageOf(browser.tab()).chart('main'))).toBe(0.4);
});

test('a chart that has gone before the first answer takes nothing with it', async () => {
  const server = layoutServer();
  server.rows.set('a', { id: 'a', rev: 1, at: 1, value: { version: 1, name: 'A', charts: {} } });
  const page = device(server);
  const [main, second] = [page.chart('main'), page.chart('second')];
  main.set(volume(0.4));
  second.set(volume(0.2));
  second.leave();
  await page.after(1000);
  expect([page.errors, page.names(), stored(server)]).toEqual([[], ['A'], [volume(0.4).layout]]);
});

test('after the end nothing is asked, sent, stored or told any more', async () => {
  const server = layoutServer();
  const row: LayoutRow = { id: 'a', rev: 1, at: 1, value: { version: 1, name: 'A', charts: {} } };
  let answer = (_: readonly LayoutRow[]) => {};
  const { asked, storage } = counted({ ...server.storage, load: () => new Promise((resolve) => (answer = resolve)) });
  const browser = browserHere();
  const page = device(server, browser, storage);
  let told = 0;
  page.store.watch(() => told++);
  page.store.destroy();
  const before = told;
  // The next trader of this browser has nothing to do with it.
  answer([row]);
  await settled();
  server.tell();
  browser.tab().all.write('row/b', JSON.stringify({ value: row.value, at: 1 }));
  await page.after(60_000);
  expect([[...browser.all.keys()], asked, told - before, page.errors]).toEqual([
    ['row/b'],
    { loads: 1, saves: 0 },
    0,
    [],
  ]);

  // A request that was stopped is no error, and not tried again.
  const stopped = counted({
    ...server.storage,
    load: ({ signal }) =>
      new Promise((_, reject) => signal.addEventListener('abort', () => reject(new Error('aborted')))),
  });
  const gone = device(server, browserHere(), stopped.storage);
  gone.store.destroy();
  await gone.after(60_000);
  expect([stopped.asked.loads, gone.errors]).toEqual([1, []]);

  const other = device(server);
  await settled();
  other.chart('main').set(volume(0.4));
  other.store.destroy();
  await other.after(10_000);
  expect(server.on.saves).toBe(1);
});

test('`ready`: at once with a layout in this browser or without a server, else after two seconds at most', async () => {
  const silent: LayoutStorage = { load: () => new Promise(() => {}), save: () => new Promise(() => {}) };
  const browser = browserHere();
  await pageOf(browser.tab()).store.ready();
  pageOf(browser.tab()).chart('main').set(volume(0.4));
  await device(layoutServer(), browser, silent).store.ready();

  const phone = device(layoutServer(), browserHere(), silent);
  let isReady = false;
  void phone.store.ready().then(() => (isReady = true));
  await phone.after(1900);
  expect(isReady).toBe(false);
  await phone.after(100);
  expect(isReady).toBe(true);
});

test('a storage whose "watch" throws is told, and it loads and saves all the same', async () => {
  const server = layoutServer();
  const page = device(server, browserHere(), {
    ...server.storage,
    watch() {
      throw new Error('offline');
    },
  });
  await page.store.ready();
  page.chart('main').set(volume(0.3));
  await page.after(1000);
  expect([page.errors, stored(server)]).toEqual([[new Error('offline')], [{ volume: { height: 0.3 } }]]);
  page.store.destroy();
});
