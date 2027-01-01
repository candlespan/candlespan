import { expect, test } from 'vitest';
import { LayoutBook } from '../../../src/layouts/book.ts';
import { applyLayouts } from '../../../src/layouts/rules.ts';
import type { LayoutRow, LayoutStorage } from '../../../src/layouts/types.ts';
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

const HOUR = 3_600_000;
test('a change goes to the server after a second, and a new device begins with it', async () => {
  const server = layoutServer();
  const desk = device(server);
  await settled();
  const main = desk.chart('main');
  main.set(volume(0.4));
  main.set({ person: { chartSettings: { grid: false } } });
  expect([desk.store.state.saving, server.rows.size]).toEqual(['saving', 0]);
  await desk.after(1000);
  expect([desk.store.state.saving, server.rows.size, server.on.saves]).toEqual(['saved', 2, 1]);

  const phone = device(server);
  expect(phone.store.state).toMatchObject({ loading: 'loading', onlyHere: false });
  await phone.store.ready();
  const there = phone.chart('main');
  expect(there.own.saved).toEqual({ ...volume(0.4), person: { chartSettings: { grid: false } } });

  // Later changes show up in both, and the symbol of each one stays.
  there.go({ symbol: 'ZETA' });
  there.set({ layout: { levels: { width: 5 } } });
  main.set(volume(0.1));
  await phone.after(1000);
  await desk.after(1000);
  server.tell();
  await settled();
  expect([main, there].map(({ own, at }) => [own.saved.layout, at.symbol])).toEqual([
    [{ volume: { height: 0.1 }, levels: { width: 5 } }, 'ACME'],
    [{ volume: { height: 0.1 }, levels: { width: 5 } }, 'ZETA'],
  ]);
  expect([desk.errors, phone.errors]).toEqual([[], []]);
});

test('what is set while the first answer is on its way goes into the layout that opens', async () => {
  const server = layoutServer();
  const desk = device(server);
  desk.chart('main').set(volume(0.4));
  await desk.after(1000);
  const phone = device(server);
  const main = phone.chart('main');
  main.set({ layout: { levels: { width: 5 } } });
  expect(phone.store.state.layouts).toEqual([]);
  await phone.after(1000);
  expect(main.own.saved.layout).toEqual({ volume: { height: 0.4 }, levels: { width: 5 } });
  expect(stored(server)).toEqual([{ volume: { height: 0.4 }, levels: { width: 5 } }]);
});

test('what this browser had before there was a server goes there, and for the person the server counts', async () => {
  const [server, browser] = [layoutServer(), browserHere()];
  const before = pageOf(browser.tab()).chart('main');
  before.set({ ...volume(0.4), person: { chartSettings: { grid: false, zone: 'UTC' } } });
  server.rows.set('person', {
    id: 'person',
    rev: 3,
    at: 1,
    value: { version: 1, settings: { chartSettings: { grid: true } } },
  });
  const page = device(server, browser);
  const main = page.chart('main');
  await page.after(1000);
  expect(stored(server)).toEqual([{ volume: { height: 0.4 } }]);
  expect(server.rows.get('person')).toMatchObject({
    rev: 4,
    value: { settings: { chartSettings: { grid: true, zone: 'UTC' } } },
  });
  expect(main.own.saved.person).toEqual({ chartSettings: { grid: true, zone: 'UTC' } });
});

test('without a connection it says so, tries again, and a page that was closed sends it the next time', async () => {
  const [server, browser] = [layoutServer(), browserHere()];
  server.on.loses = 'request';
  const page = device(server, browser);
  await settled();
  expect(page.store.state).toMatchObject({ loading: 'not-loaded', saving: 'saved' });
  page.chart('main').set(volume(0.4));
  await page.after(30_000);
  await page.after(30_000);
  expect(page.store.state).toMatchObject({ saving: 'waiting', onlyOnThisPage: false });
  expect(page.errors).toHaveLength(1);
  expect(await page.store.flush()).toBe(1);
  page.store.destroy();

  server.on.loses = null;
  const next = device(server, browser);
  expect(heightOf(next.chart('main'))).toBe(0.4);
  await next.after(1000);
  expect([stored(server), next.store.state.saving]).toEqual([[{ volume: { height: 0.4 } }], 'saved']);
});

test('an answer that was lost: what the trader has taken back meanwhile stays taken back', async () => {
  const server = layoutServer();
  const page = device(server);
  const main = page.chart('main');
  main.set(volume(0.2));
  await page.after(1000);
  server.on.loses = 'answer';
  main.set(volume(0.4));
  await page.after(1000);
  expect(stored(server)).toEqual([{ volume: { height: 0.4 } }]);
  main.set(volume(0.2));
  server.on.loses = null;
  await page.after(30_000);
  expect([stored(server), heightOf(main), page.store.state.saving]).toEqual([
    [{ volume: { height: 0.2 } }],
    0.2,
    'saved',
  ]);
});

test('what was taken back after a lost answer stays taken back, also when another device has changed something else since', async () => {
  const server = layoutServer();
  const desk = device(server);
  const atDesk = desk.chart('main');
  atDesk.set(volume(0.2));
  await desk.after(1000);
  const phone = device(server);
  await phone.store.ready();
  const onPhone = phone.chart('main');
  server.on.loses = 'answer';
  atDesk.set(volume(0.4));
  await desk.store.flush();
  atDesk.set(volume(0.2));
  server.on.loses = null;
  await phone.store.flush();
  onPhone.set({ layout: { levels: { width: 5 } } });
  await phone.store.flush();
  await desk.after(30_000);
  expect(stored(server)).toEqual([{ volume: { height: 0.2 }, levels: { width: 5 } }]);
  expect(heightOf(atDesk)).toBe(0.2);
});

test('a drawing that was deleted and brought back keeps the change of another device, if the request with the deletion was lost', async () => {
  const drawn = (...all: object[]) => ({ person: { drawings: { all } } }) as never;
  const [a, b, c] = [{ key: 'a', price: 10 }, { key: 'b' }, { key: 'c' }];
  const changed = { key: 'a', price: 20 };
  // `answer`: the server has it, so the deletion was there before the change of the other one. `rest`: what the deletion leaves.
  for (const [loses, before, rest, atPhone, expected] of [
    ['request', [a, b], [b], [changed, b], [changed, b]],
    ['request', [a, b], [b], [a, b, c], [a, b, c]],
    ['answer', [a, b], [b], [b, c], [a, b, c]],
    // Two were deleted, and the other device has deleted one of them itself.
    ['request', [a, b, c], [c], [changed, c], [changed, c]],
    // Two were deleted, and the other device has brought one of them back.
    ['answer', [a, b, c], [c], [changed, c], [changed, b, c]],
  ] as const) {
    const server = layoutServer();
    const desk = device(server);
    const atDesk = desk.chart('main');
    atDesk.set(drawn(...before));
    await desk.after(1000);
    server.on.loses = loses;
    atDesk.set(drawn(...rest));
    await desk.store.flush();
    server.on.loses = null;
    const phone = device(server);
    await phone.store.ready();
    phone.chart('main').set(drawn(...atPhone));
    await phone.store.flush();
    atDesk.set(drawn(...before));
    await desk.store.flush();
    expect([loses, server.rows.get('person')!.value]).toMatchObject([
      loses,
      { settings: { drawings: { all: expected } } },
    ]);
  }
});

test('of several that were sent without an answer each one that is among what the server has counts as arrived', () => {
  const of = (name: string, page: number) => ({ version: 1, name, charts: {}, page });
  const removed = null;
  for (const [sent, now, there, expected] of [
    // Renamed, and back again. The first request has arrived, the second one has not.
    [[of('B', 1), of('A', 1)], of('A', 1), of('B', 2), of('A', 2)],
    // None of them has: the name is from another device.
    [[of('B', 1)], of('A', 1), of('C', 2), of('C', 2)],
    // Two changes, each with a request of its own.
    [[of('B', 1), of('B', 3)], of('A', 1), of('B', 3), of('A', 1)],
    // Removed and brought back. Whether that request has arrived nobody knows, and what another device has changed stays.
    [[removed], of('A', 1), of('B', 2), of('B', 2)],
  ] as const) {
    const book = new LayoutBook(browserHere().tab().all, () => 1);
    book.take({ id: 'a', rev: 1, value: of('A', 1), at: 1 }, null);
    for (const each of sent) {
      book.put('a', each);
      book.sending(book.row('a')!);
    }
    book.put('a', now);
    book.takeAll([{ id: 'a', rev: 3, value: there, at: 2 }], book.rows);
    expect([sent, book.row('a')!.value]).toEqual([sent, expected]);
  }
});

test('a save that never ends: after 15 s it counts as lost', async () => {
  const server = layoutServer();
  const page = device(server);
  await settled();
  page.chart('main').set(volume(0.2));
  server.on.wait = () => new Promise(() => {});
  await page.after(1000);
  expect(page.store.state.saving).toBe('saving');
  server.on.wait = () => Promise.resolve();
  await page.after(15_000);
  expect(page.store.state.saving).toBe('waiting');
  await page.after(1000);
  expect([page.store.state.saving, server.rows.size]).toEqual(['saved', 1]);
});

test.each([
  ['three devices', false],
  ['three devices, one with two tabs, and answers that come late', true],
])(
  'made-up days of %s with lost requests and lost answers: no change that one device alone has made is lost',
  async (_, hasTabs) => {
    for (let day = 0; day < 40; day++) {
      let seed = day + 1;
      const random = () => (seed = (seed * 16807) % 2147483647) / 2147483647;
      const server = layoutServer();
      const first = device(server);
      first.chart('main').set({ layout: { start: { at: 0 } } });
      await first.after(1000);
      const shared = browserHere();
      const pages = [first, device(server), device(server, shared), ...(hasTabs ? [device(server, shared)] : [])];
      const any = () => Math.floor(random() * pages.length);
      await settled();
      const charts = pages.map((page, i) => (i ? page.chart('main') : null));
      const main = (i: number) => charts[i] ?? (charts[i] = pages[i]!.chart('second'));
      const mine: Record<string, number>[] = pages.map(() => ({}));
      for (let step = 0; step < 40; step++) {
        const i = any();
        server.on.loses = random() < 0.3 ? 'request' : random() < 0.4 ? 'answer' : null;
        const name = `key${Math.floor(random() * 3)}`;
        mine[i]![name] = hasTabs ? step : Math.floor(random() * 3);
        main(i).set({ layout: { [`of${i}`]: { ...mine[i] } } });
        let arrive = () => {};
        if (hasTabs && random() < 0.3) {
          const arrived = new Promise<void>((resolve) => (arrive = resolve));
          server.on.wait = () => arrived;
          await pages[any()]!.after(random() * 3000);
          server.on.wait = () => Promise.resolve();
        }
        await pages[any()]!.after(random() * 3000);
        arrive();
        if (random() < 0.2) {
          server.tell();
        }
      }
      server.on.loses = null;
      for (let round = 0; round < 3; round++) {
        for (const page of pages) {
          await page.after(10_000);
        }
      }
      server.tell();
      await settled();
      const { charts: all } = [...server.rows.values()][0]!.value as any;
      expect({ ...all.main.settings, ...all.second?.settings }, `day ${day}`).toMatchObject(
        Object.fromEntries(mine.flatMap((own, i) => (Object.keys(own).length ? [[`of${i}`, own]] : []))),
      );
      for (const page of pages) {
        expect(page.store.state).toMatchObject({ saving: 'saved', loading: 'loaded' });
      }
      for (const page of pages) {
        page.store.destroy();
      }
    }
  },
);

test('a layout that the server does not want stays here with the reason, and is sent again after a change', async () => {
  const server = layoutServer();
  let asked = 0;
  const refused = { text: 'You have too many layouts' };
  const browser = browserHere();
  const page = device(server, browser, {
    ...server.storage,
    save: async (changes) => {
      asked++;
      return changes.map(({ id }) => ({ id, refused }));
    },
  });
  const main = page.chart('main');
  main.set(volume(0.4));
  await page.after(1000);
  await page.after(30_000);
  expect(page.store.state).toMatchObject({ saving: 'waiting', problem: refused });
  expect([asked, heightOf(main)]).toEqual([1, 0.4]);
  main.set(volume(0.5));
  await page.after(1000);
  expect(asked).toBe(2);
  // It has none of them, so the browser does not keep them beside the one of now.
  expect([...browser.all.values()].filter((text) => text.includes('sent'))).toEqual([]);
});

test('two tabs send the same, one of them is refused and the other answer is lost: a change after that stays', async () => {
  const [server, browser] = [layoutServer(), browserHere()];
  const a = device(server, browser);
  const b = device(server, browser, {
    ...server.storage,
    save: async (changes) => changes.map(({ id }) => ({ id, refused: { text: 'Too many requests' } })),
  });
  await settled();
  const [inA, inB] = [a.chart('main'), b.chart('main')];
  server.on.loses = 'answer';
  inA.set({ person: { chartSettings: { zone: 'UTC' } } });
  await a.after(1000);
  a.store.destroy();
  server.on.loses = null;
  await b.store.flush();
  inB.set({ person: { chartSettings: { zone: 'Asia/Tokyo' } } });
  b.store.destroy();
  const next = device(server, browser);
  await next.after(5000);
  expect(server.rows.get('person')!.value).toEqual({
    version: 1,
    settings: { chartSettings: { zone: 'Asia/Tokyo' } },
  });
});

test('the first answer is lost, and then the page ends often without a connection: nothing that was added goes', async () => {
  const [server, browser] = [layoutServer(), browserHere()];
  let seen = (_: boolean) => {};
  const watch = (changed: typeof seen) => {
    seen = changed;
    return () => {};
  };
  const page = device(server, {
    ...browser,
    tab: () => ({ ...browser.tab(), page: { watch, whenFree: (run) => run() } }),
  });
  await settled();
  const main = page.chart('main');
  const lines = (count: number) => Array.from({ length: count }, (_, i) => ({ key: `line ${i}` }));
  main.set({ layout: { levels: { all: lines(1) } } });
  server.on.loses = 'answer';
  await page.after(1000);
  server.on.loses = 'request';
  for (let count = 2; count <= 9; count++) {
    main.set({ layout: { levels: { all: lines(count) } } });
    seen(false);
    await settled();
  }
  server.on.loses = null;
  await page.after(60_000);
  expect(page.store.state.saving).toBe('saved');
  expect([main.own.saved.layout, ...stored(server)]).toEqual(Array(2).fill({ levels: { all: lines(9) } }));
});

test('answers that make no sense change nothing, and are told once', async () => {
  const server = layoutServer();
  for (const wrong of [
    null,
    'no',
    {},
    { refused: 'Sign in' },
    { refused: {} },
    [null],
    [{ id: 'a' }],
    [{ id: 5, rev: 1, at: 1, value: null }],
    [{ id: 'a', rev: 1, at: 1, value: 'b' }],
    // In nanoseconds, which no Date can hold.
    [{ id: 'a', rev: 1, at: 1.79e18, value: { version: 1, name: 'A', charts: {} } }],
  ]) {
    const page = device(server, browserHere(), { ...server.storage, load: async () => wrong as any });
    const main = page.chart('main');
    main.set(volume(0.4));
    await page.after(5000);
    expect([page.store.state.loading, page.errors.length, heightOf(main)]).toEqual(['not-loaded', 1, 0.4]);
  }
  // It gives the old one again and again, and stores nothing.
  let row: LayoutRow | undefined;
  const page = device(server, browserHere(), {
    ...server.storage,
    save: async (changes, call) => (row ? [row] : ([row] = (await server.storage.save(changes, call)) as LayoutRow[])),
  });
  await settled();
  const main = page.chart('main');
  main.set(volume(0.4));
  await page.after(1000);
  main.set(volume(0.5));
  await page.after(1000);
  expect([page.store.state.saving, page.errors.length, heightOf(main)]).toEqual(['waiting', 1, 0.5]);
});

test('a removed layout goes everywhere, "Undo" brings it back, and one that the server has lost is sent again', async () => {
  const server = layoutServer();
  const [desk, phone] = [device(server), device(server)];
  await settled();
  const main = desk.chart('main');
  main.set(volume(0.4));
  desk.store.create('Second');
  await desk.after(1000);
  server.tell();
  await settled();
  expect(phone.names()).toEqual([null, 'Second']);
  desk.store.remove(desk.store.state.open!);
  await desk.after(1000);
  server.tell();
  await settled();
  expect(phone.names()).toEqual([null]);
  desk.store.undo();
  await desk.after(1000);
  server.tell();
  await settled();
  expect(phone.names()).toEqual([null, 'Second']);
  server.rows.clear();
  server.tell();
  await settled();
  expect([server.rows.size, phone.names()]).toEqual([2, [null, 'Second']]);
});

test('earlier versions come from the server, and what was there before a way back stays among them', async () => {
  const clock = { now: 0 };
  const server = layoutServer(() => clock.now);
  const page = device(server);
  const main = page.chart('main');
  for (const [i, height] of [0.1, 0.2, 0.3].entries()) {
    clock.now = i * 5 * HOUR;
    main.set(volume(height));
    await page.after(1000);
  }
  const id = page.store.state.open!;
  // One in nanoseconds could not be written into the list.
  const kept = server.earlier.get(id)!;
  server.earlier.set(id, [{ ...kept[0]!, at: 1.79e18 }, ...kept]);
  const all = await page.store.earlier(id);
  expect(all.map(({ at }) => at / HOUR)).toEqual([5, 0]);
  server.earlier.set(id, kept);
  page.store.goBack(id, all[1]!.at);
  await page.after(1000);
  expect(heightOf(main)).toBe(0.1);
  expect((await page.store.earlier(id)).map(({ at }) => at / HOUR)).toEqual([10, 5, 0]);
});

test('a way back and "Undo" never take away silently what another device has changed meanwhile', async () => {
  const clock = { now: 0 };
  const server = layoutServer(() => clock.now);
  const [desk, phone] = [device(server), device(server)];
  const both = async () => {
    for (const { store } of [phone, desk, phone]) {
      await store.flush();
    }
    server.tell();
    await settled();
  };
  const chart = desk.chart('main');
  chart.set(volume(0.1));
  await desk.after(1000);
  clock.now = 5 * HOUR;
  chart.set(volume(0.2));
  await both();
  const other = phone.chart('main');
  const id = desk.store.state.open!;
  phone.store.open(id);
  // The desk goes back without having heard of the phone.
  other.set({ layout: { volume: { height: 0.3 }, rsi: { length: 7 } } });
  await phone.store.flush();
  desk.store.goBack(id, (await desk.store.earlier(id)).at(-1)!.at);
  await both();
  expect(chart.own.saved.layout).toEqual({ volume: { height: 0.1 }, rsi: { length: 7 } });
  expect(server.earlier.get(id)!.map(({ value }) => value.charts.main!.settings)).toContainEqual({
    volume: { height: 0.3 },
    rsi: { length: 7 },
  });
  // It takes that back after the phone has changed something again.
  other.set({ layout: { rsi: { length: 9 } } });
  await both();
  desk.store.undo();
  await both();
  expect(chart.own.saved.layout).toEqual({ volume: { height: 0.2 }, rsi: { length: 9 } });
  // A removed one that somebody goes on with is there already.
  desk.store.remove(id);
  await both();
  other.set({ layout: { rsi: { length: 11 } } });
  await both();
  desk.store.undo();
  await both();
  expect(other.own.saved.layout!.rsi).toEqual({ length: 11 });
});

test('a page that is closed sends at once and waits for nothing', async () => {
  const [server, browser] = [layoutServer(), browserHere()];
  const leaving: boolean[] = [];
  let seen = (_: boolean) => {};
  const here = {
    ...browser.tab(),
    page: { watch: (hears: typeof seen) => ((seen = hears), () => {}), whenFree: (run: () => void) => run() },
  };
  const timers = new FakeClock();
  const page = pageOf(
    here,
    { now: 1 },
    { ...server.storage, save: (changes, call) => (leaving.push(call.leaving), server.storage.save(changes, call)) },
    timers,
  );
  await settled();
  page.chart('main').set(volume(0.4));
  seen(false);
  await settled();
  expect([leaving, stored(server)]).toEqual([[true], [{ volume: { height: 0.4 } }]]);
  seen(true);
  await settled();
  expect([page.store.state.saving, server.on.saves]).toEqual(['saved', 1]);
});

test('what arrives waits until nothing is in use', async () => {
  const server = layoutServer();
  const desk = device(server);
  const deskMain = desk.chart('main');
  deskMain.set(volume(0.4));
  await desk.after(1000);
  // Before there is a chart nothing waits for it.
  let free: (() => void) | null = () => {};
  const here = {
    ...browserHere().tab(),
    page: { watch: () => () => {}, whenFree: (run: () => void) => void (free ? (free = run) : run()) },
  };
  const phone = pageOf(here, { now: 1 }, server.storage, new FakeClock());
  await phone.store.ready();
  const main = phone.chart('main');
  expect(heightOf(main)).toBe(0.4);
  deskMain.set(volume(0.1));
  await desk.after(1000);
  server.tell();
  await settled();
  expect(heightOf(main)).toBe(0.4);
  // What is set meanwhile is put together with it.
  main.set({ layout: { levels: { width: 5 } } });
  free();
  expect(main.own.saved.layout).toEqual({ volume: { height: 0.1 }, levels: { width: 5 } });
});

test('the rule of a server', () => {
  const layout = (name: string) => ({ version: 1 as const, name, charts: {} });
  const user = { rows: new Map<string, LayoutRow>(), earlier: new Map() };
  const [first] = applyLayouts(user, [{ id: 'a', basedOn: 0, value: layout('A') }], 1);
  expect(first).toEqual({ id: 'a', rev: 1, value: layout('A'), at: 1 });
  // Of two devices that begin with the same one only the first is stored, and the other one gets it.
  expect(applyLayouts(user, [{ id: 'a', basedOn: 1, value: layout('B') }], 2)).toMatchObject([{ rev: 2 }]);
  expect(applyLayouts(user, [{ id: 'a', basedOn: 1, value: layout('C') }], 3)).toMatchObject([
    { rev: 2, value: { name: 'B' } },
  ]);
  expect(applyLayouts(user, [{ id: 'a', basedOn: 1, value: layout('B') }], 4)).toMatchObject([{ rev: 2, at: 2 }]);
  expect(applyLayouts(user, [{ id: 'gone', basedOn: 7, value: layout('C') }], 5)).toEqual([
    { id: 'gone', rev: 0, value: null, at: 5 },
  ]);
  expect(user.earlier.size).toBe(0);
  applyLayouts(user, [{ id: 'a', basedOn: 2, value: null }], 5 * HOUR);
  expect(user.earlier.get('a')).toEqual([{ at: 2, value: layout('B') }]);
  applyLayouts(user, [], 40 * 24 * HOUR);
  expect([user.rows.size, user.earlier.size]).toEqual([0, 0]);
});

test('news that comes while an older answer is on its way is loaded too', async () => {
  const server = layoutServer();
  let onItsWay: Promise<void> | undefined;
  const slow: LayoutStorage = {
    ...server.storage,
    async load(call) {
      const answer = await server.storage.load(call);
      await onItsWay;
      return answer;
    },
  };
  const [desk, phone] = [device(server), device(server, browserHere(), slow)];
  await settled();
  const [here, there] = [desk.chart('main'), phone.chart('main')];
  here.set(volume(0.4));
  await desk.after(1000);
  let arrive = () => {};
  onItsWay = new Promise((resolve) => (arrive = resolve));
  server.tell();
  await settled();
  here.set(volume(0.1));
  await desk.after(1000);
  server.tell();
  onItsWay = undefined;
  arrive();
  await settled();
  expect([stored(server), heightOf(there)]).toEqual([[{ volume: { height: 0.1 } }], 0.1]);
});

test('two tabs without room that have heard of the server: neither one sends back what the other one has changed', async () => {
  const [server, browser] = [layoutServer(), browserHere()];
  const a = device(server, browser);
  await settled();
  const inA = a.chart('main');
  inA.set({ layout: { volume: { height: 0.1 }, levels: { width: 1 }, rsi: { length: 1 } } });
  await a.after(1000);
  const b = device(server, browser);
  const inB = b.chart('main');
  const phone = device(server);
  await phone.store.ready();
  browser.on.isFull = true;
  phone.chart('main').set(volume(0.2));
  await phone.after(1000);
  server.tell();
  await settled();
  inA.set({ layout: { levels: { width: 5 } } });
  browser.on.isFull = false;
  inB.set({ layout: { volume: { height: 0.3 } } });
  for (let round = 0; round < 3; round++) {
    for (const page of [b, a, phone]) {
      await page.after(5000);
    }
  }
  const all = { volume: { height: 0.3 }, levels: { width: 5 }, rsi: { length: 1 } };
  expect([inA.own.saved.layout, inB.own.saved.layout, stored(server)]).toEqual([all, all, [all]]);
});

/** The storage of a server whose answers wait until `arrive()`, in the order that the test wants. `late`: also the request does. */
function slow(storage: LayoutStorage, asks: 'load' | 'save') {
  const waiting: (() => void)[] = [];
  const on = { isSlow: false, isLate: false };
  const wait = () => new Promise<void>((resolve) => waiting.push(resolve));
  const run = async <T>(ask: () => Promise<T>) => {
    const isSlow = on.isSlow;
    if (isSlow && on.isLate) {
      await wait();
    }
    const answer = await ask();
    if (isSlow && !on.isLate) {
      await wait();
    }
    return answer;
  };
  const slowly: LayoutStorage = {
    ...storage,
    load: (call) => (asks === 'load' ? run(() => storage.load(call)) : storage.load(call)),
    save: (changes, call) => (asks === 'save' ? run(() => storage.save(changes, call)) : storage.save(changes, call)),
  };
  return {
    on,
    storage: slowly,
    async arrive() {
      on.isSlow = false;
      for (const go of waiting.splice(0)) {
        go();
      }
      await settled();
    },
  };
}

test('two tabs send at the same time: the answer to an older request takes nothing back', async () => {
  // `last`: also the way back to what the server had before.
  for (const start of [undefined, 0.1]) {
    for (const last of [0.4, 0.1]) {
      for (const isLate of [false, true]) {
        for (const isFirst of [false, true]) {
          const [server, browser] = [layoutServer(), browserHere()];
          const line = slow(server.storage, 'save');
          const a = device(server, browser, line.storage);
          await settled();
          const inA = a.chart('main');
          if (start) {
            inA.set(volume(start));
            await a.after(1000);
          }
          const b = device(server, browser);
          await settled();
          const inB = b.chart('main');
          Object.assign(line.on, { isSlow: true, isLate });
          inA.set(volume(0.2));
          await a.after(1000);
          inA.set(volume(last));
          // The answer to A comes before or after the one to B.
          if (isFirst) {
            await line.arrive();
          }
          await b.after(5000);
          await line.arrive();
          await a.after(5000);
          await b.after(5000);
          server.tell();
          await settled();
          expect(
            [heightOf(inA), heightOf(inB), stored(server), a.store.state.saving, b.store.state.saving],
            JSON.stringify({ start, last, isLate, isFirst }),
          ).toEqual([last, last, [volume(last).layout], 'saved', 'saved']);
        }
      }
    }
  }
});

test('a page that is closed while two of its requests are on their way: the last change counts at the next visit', async () => {
  const [server, browser] = [layoutServer(), browserHere()];
  const line = slow(server.storage, 'save');
  const page = device(server, browser, line.storage);
  await settled();
  const main = page.chart('main');
  line.on.isSlow = true;
  main.set(volume(0.2));
  await page.after(1000);
  main.set(volume(0.4));
  page.store.destroy();
  await line.arrive();
  const next = device(server, browser);
  await next.after(5000);
  expect([heightOf(next.chart('main')), stored(server)]).toEqual([0.4, [volume(0.4).layout]]);
});

/** Two tabs of one browser, with a layout that the server has. The second one can wait for what it loads. */
async function twoTabs() {
  const [server, browser] = [layoutServer(), browserHere()];
  const line = slow(server.storage, 'load');
  const [a, b] = [device(server, browser), device(server, browser, line.storage)];
  await settled();
  const [inA, inB] = [a.chart('main'), b.chart('main')];
  inA.set(volume(0.1));
  await a.after(1000);
  await b.after(5000);
  const id = a.store.state.open!;
  return { server, browser, line, a, b, inA, inB, id };
}

test('an answer that is older than what another tab has stored meanwhile takes nothing back', async () => {
  const { server, line, a, b, inA, inB, id } = await twoTabs();
  line.on.isSlow = true;
  const loaded = b.store.flush();
  server.tell();
  await settled();
  inA.set(volume(0.2));
  const second = a.store.create('Second');
  await a.after(1000);
  const before = [...server.rows];
  await line.arrive();
  await loaded;
  // `Second` is no layout that the server has lost.
  expect([heightOf(inA), a.names(), b.names()]).toEqual([0.2, [null, 'Second'], [null, 'Second']]);
  for (const page of [a, b]) {
    await page.after(5000);
  }
  expect([...server.rows]).toEqual(before);
  b.store.open(id);
  expect(heightOf(inB)).toBe(0.2);

  // Removed and stored while the answer is on its way.
  line.on.isSlow = true;
  server.tell();
  await settled();
  a.store.remove(second);
  await a.after(1000);
  await line.arrive();
  for (const page of [a, b]) {
    await page.after(5000);
  }
  expect([a.names(), b.names(), server.rows.get(second)!.value]).toEqual([[null], [null], null]);
});

test('a server that was set back to a backup: its lower numbers count, and saving goes on', async () => {
  for (const isChanged of [false, true]) {
    const { server, a, b, inA, inB, id } = await twoTabs();
    const backup = new Map(server.rows);
    for (const height of [0.2, 0.3]) {
      inA.set({ layout: { volume: { height }, levels: { width: 1 } } });
      await a.after(1000);
    }
    expect(server.rows.get(id)!.rev).toBe(3);
    server.rows.clear();
    for (const [name, row] of backup) {
      server.rows.set(name, row);
    }
    // One tab saves before anybody has asked, or both only ask.
    if (isChanged) {
      inA.set({ layout: { levels: { width: 5 } } });
    } else {
      server.tell();
    }
    for (const page of [a, b]) {
      await page.after(5000);
    }
    const all = isChanged ? { volume: { height: 0.1 }, levels: { width: 5 } } : { volume: { height: 0.1 } };
    expect([inA.own.saved.layout, inB.own.saved.layout, stored(server)]).toEqual([all, all, [all]]);
    inB.set(volume(0.4));
    for (const page of [b, a]) {
      await page.after(5000);
    }
    expect([stored(server), a.errors, b.errors]).toEqual([[{ ...all, ...volume(0.4).layout }], [], []]);
    expect([a.store.state.saving, b.store.state.saving]).toEqual(['saved', 'saved']);
  }
});
