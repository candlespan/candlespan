// Two devices, or a device and the answers that it never got: nothing that a trader has set goes away silently.
import { expect, test } from 'vitest';
import { LayoutBook } from '../../../src/layouts/book.ts';
import { applyLayouts } from '../../../src/layouts/rules.ts';
import type { LayoutRow, StoredLayout } from '../../../src/layouts/types.ts';
import type { SavedChart } from '../../../src/module-apis.ts';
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

const HOUR = 3_600_000;
const DAY = 24 * HOUR;
const layout = (name: string): StoredLayout => ({ version: 1, name, charts: {} });

test('a new layout whose answer was lost, and that another device has changed since: both changes stay', async () => {
  const server = layoutServer();
  const desk = device(server);
  await settled();
  const main = desk.chart('main');
  server.on.loses = 'answer';
  main.set({ layout: { volume: { height: 0.4 }, levels: { width: 1 } } });
  await desk.after(1000);
  server.on.loses = null;
  const phone = device(server);
  await phone.store.ready();
  phone.chart('main').set({ layout: { levels: { width: 5 } } });
  await phone.store.flush();
  main.set(volume(0.1));
  await desk.after(5000);
  expect(stored(server)).toEqual([{ volume: { height: 0.1 }, levels: { width: 5 } }]);
  expect(main.own.saved.layout).toEqual({ volume: { height: 0.1 }, levels: { width: 5 } });
});

test('the colors of a person on two devices: what only one of them has changed counts', async () => {
  const server = layoutServer();
  const [desk, phone] = [device(server), device(server)];
  await settled();
  const [main, other] = [desk.chart('main'), phone.chart('main')];
  main.set({ person: { chartSettings: { grid: false, zone: 'UTC' } } });
  await desk.after(1000);
  server.tell();
  await settled();
  expect(other.own.saved.person).toEqual({ chartSettings: { grid: false, zone: 'UTC' } });
  other.set({ person: { chartSettings: { grid: false, zone: 'Asia/Tokyo' } } });
  await phone.store.flush();
  main.set({ person: { chartSettings: { grid: true, zone: 'UTC' } } });
  await desk.after(1000);
  expect(server.rows.get('person')!.value).toEqual({
    version: 1,
    settings: { chartSettings: { grid: true, zone: 'Asia/Tokyo' } },
  });
  expect(main.own.saved.person).toEqual({ chartSettings: { grid: true, zone: 'Asia/Tokyo' } });
});

test('the first setting of a person whose answer was lost, and that another new device has put something beside: a change of it stays', async () => {
  const server = layoutServer();
  const desk = device(server);
  await settled();
  const main = desk.chart('main');
  server.on.loses = 'answer';
  main.set({ person: { chartSettings: { zone: 'UTC' } } });
  await desk.after(1000);
  server.on.loses = null;
  const phone = device(server);
  await phone.store.ready();
  phone.chart('main').set({ person: { chartSettings: { zone: 'UTC', grid: false } } });
  await phone.store.flush();
  main.set({ person: { chartSettings: { zone: 'Asia/Tokyo' } } });
  await desk.after(5000);
  const both = { chartSettings: { zone: 'Asia/Tokyo', grid: false } };
  expect(main.own.saved.person).toEqual(both);
  expect(server.rows.get('person')!.value).toEqual({ version: 1, settings: both });
});

test.each([
  ['asked for after both', 2],
  ['asked for between them', 1],
  ['asked for before both', 0],
])('the first settings of a person, sent twice without an answer, and another new device beside: %s', (_, after) => {
  const person = (chartSettings: object) => ({ version: 1, settings: { chartSettings } });
  const taken = (sent: readonly object[], now: object, there: object) => {
    const book = new LayoutBook(browserHere().tab().all, () => 1);
    const states = sent.map((each) => {
      book.put('person', person(each));
      book.sending(book.row('person')!);
      return book.rows;
    });
    book.put('person', person(now));
    book.takeAll([{ id: 'person', at: 2, rev: 2, value: person(there) }], states[after - 1] ?? []);
    expect(book.row('person')).toMatchObject({ base: person(there) });
    return book.row('person')!.value;
  };
  // What the other one has changed since counts, and what was changed here after the last one that was sent.
  const [utc, tokyo] = [{ zone: 'UTC' }, { zone: 'Asia/Tokyo' }];
  expect(taken([utc, { ...utc, grid: false }], { ...tokyo, grid: false }, { ...utc, grid: true })).toEqual(
    person({ ...tokyo, grid: true }),
  );
  // Only the first one has arrived: the second one is a change of here too.
  expect(taken([utc, tokyo], { ...tokyo, seconds: true }, { ...utc, grid: false })).toEqual(
    person({ ...tokyo, seconds: true, grid: false }),
  );
});

test('the drawings of before there were layouts come to those that the server has, once', async () => {
  const kept = {
    saved: { person: { drawings: { all: [{ key: 'old' }, { key: 'gone' }] } } } as SavedChart,
    last: null,
  };
  const keys = (saved: SavedChart) => (saved.person as any).drawings.all.map(({ key }: { key: string }) => key).sort();
  for (const isReady of [true, false]) {
    const [server, browser] = [layoutServer(), browserHere(() => kept)];
    server.rows.set('person', {
      id: 'person',
      rev: 3,
      at: 1,
      value: { version: 1, settings: { chartSettings: { grid: true }, drawings: { all: [{ key: 'theirs' }] } } },
    });
    const page = device(server, browser);
    // With `ready` there is no chart yet when the answer comes.
    if (isReady) {
      await page.store.ready();
    }
    const main = page.chart('main');
    await page.after(1000);
    expect(keys(main.own.saved)).toEqual(['gone', 'old', 'theirs']);
    expect(keys({ person: (server.rows.get('person')!.value as any).settings })).toEqual(['gone', 'old', 'theirs']);
    const { drawings } = main.own.saved.person as any;
    main.set({ person: { drawings: { all: drawings.all.filter(({ key }: any) => key !== 'gone') } } } as SavedChart);
    await page.after(1000);
    const next = device(server, browser);
    const again = next.chart('main');
    await next.after(1000);
    expect(keys(again.own.saved)).toEqual(['old', 'theirs']);
  }
});

test('the drawings of before there were layouts go to a server that has none, with the first change of anything', async () => {
  const kept = { saved: { person: { drawings: { all: [{ key: 'old' }] } } } as SavedChart, last: null };
  const server = layoutServer();
  const page = device(
    server,
    browserHere(() => kept),
  );
  await page.store.ready();
  page.chart('main').set(volume(0.4));
  await page.after(1000);
  const phone = device(server);
  await phone.store.ready();
  expect(phone.chart('main').own.saved).toEqual({ ...volume(0.4), person: kept.saved.person });
});

test('they go there too when the first thing is a new layout with a name', async () => {
  const kept = { saved: { person: { drawings: { all: [{ key: 'old' }] } } } as SavedChart, last: null };
  const server = layoutServer();
  const page = device(
    server,
    browserHere(() => kept),
  );
  await page.store.ready();
  page.chart('main');
  page.store.create('Desk');
  await page.after(1000);
  expect(server.rows.get('person')?.value).toEqual({ version: 1, settings: kept.saved.person });
  expect(page.store.state.saving).toBe('saved');
});

test('a layout of the server counts for its charts, and one that it does not have goes on with what it had before', async () => {
  const kept = { saved: volume(0.35), last: null };
  const [server, browser] = [layoutServer(), browserHere(() => kept)];
  const other = device(server);
  other.chart('main').set(volume(0.1));
  await other.after(1000);
  const page = device(server, browser);
  await page.store.ready();
  expect([page.chart('main'), page.chart('second')].map(heightOf)).toEqual([0.1, 0.35]);
});

test('several changes before the first answer all count', async () => {
  const server = layoutServer();
  const desk = device(server);
  desk.chart('main').set({ layout: { volume: { height: 0.4 }, levels: { width: 1 } } });
  await desk.after(1000);
  const phone = device(server);
  const main = phone.chart('main');
  main.set(volume(0.3));
  main.set({ layout: { levels: { width: 5 } } });
  await phone.after(1000);
  expect(main.own.saved.layout).toEqual({ volume: { height: 0.3 }, levels: { width: 5 } });
});

test('a new device opens the layout that was stored last, with the symbol of its last change', async () => {
  const server = layoutServer();
  const row = (id: string, at: number): LayoutRow => ({
    id,
    rev: 1,
    at,
    value: { ...layout(id), charts: { main: { opens: { symbol: id, interval: '1D' }, settings: {} } } },
  });
  for (const each of [row('a', 1), row('b', 5), row('c', 3)]) {
    server.rows.set(each.id, each);
  }
  const desk = device(server);
  await desk.store.ready();
  expect([desk.store.state.open, desk.store.last('main')]).toEqual(['b', { symbol: 'b', interval: '1D' }]);
  expect(desk.store.state.savedAt).toBe(5);
  const main = desk.chart('main');
  main.go({ symbol: 'ZETA', interval: '5m' });
  main.set(volume(0.4));
  await desk.after(1000);
  const phone = device(server);
  await phone.store.ready();
  phone.store.open('b');
  expect(phone.store.last('main')).toEqual({ symbol: 'ZETA', interval: '5m' });
});

test('a deleted layout is gone from the browser once the server has forgotten it', async () => {
  const [server, browser] = [layoutServer(), browserHere()];
  const page = device(server, browser);
  await settled();
  page.chart('main').set(volume(0.4));
  const id = page.store.state.open!;
  await page.after(1000);
  page.store.remove(id);
  await page.after(1000);
  expect(server.rows.get(id)!.value).toBe(null);
  server.rows.delete(id);
  server.tell();
  await settled();
  await page.after(1000);
  expect([page.names(), server.rows.size, [...browser.all.keys()]]).toEqual([[], 0, []]);
});

test('only a deleted layout goes after 30 days, with its earlier versions. One that nobody has touched stays', () => {
  const clock = { now: 0 };
  const browser = browserHere();
  const { store, chart, names } = pageOf(browser.tab(), clock);
  const main = chart('main');
  main.set(volume(0.1));
  store.rename(store.state.open!, 'Old');
  const gone = store.create('Gone');
  clock.now = 5 * HOUR;
  main.set(volume(0.2));
  store.remove(gone);
  const kept = () => [...browser.all.keys()].filter((name) => name.endsWith(gone));
  expect(kept()).toHaveLength(2);
  clock.now += 30 * DAY - 1;
  store.create('Now');
  expect(kept()).toHaveLength(2);
  clock.now += 1;
  main.set(volume(0.3));
  expect(kept()).toEqual([]);
  expect(names()).toEqual(['Now', 'Old']);
});

test('changes shortly after each other are one earlier version, also on the server', async () => {
  const clock = { now: 0 };
  const server = layoutServer(() => clock.now);
  const page = device(server);
  const main = page.chart('main');
  for (const [hour, height] of [
    [0, 0.1],
    [1, 0.2],
    [2, 0.3],
    [7, 0.4],
    [8, 0.5],
  ] as const) {
    clock.now = hour * HOUR;
    main.set(volume(height));
    await page.after(1000);
  }
  const heights = async () =>
    (await page.store.earlier(page.store.state.open!)).map(({ value }) => value.charts.main!.settings.volume!.height);
  expect(await heights()).toEqual([0.3]);
});

test('earlier versions of a server without them, or that cannot give them, are those of this browser', async () => {
  const server = layoutServer();
  for (const earlier of [
    undefined,
    async () => {
      throw new Error('offline');
    },
    async () => null as any,
  ]) {
    const browser = browserHere();
    const clock = { now: 0 };
    const old = pageOf(browser.tab(), clock).chart('main');
    old.set(volume(0.1));
    clock.now = 5 * HOUR;
    old.set(volume(0.2));
    const page = device(server, browser, { ...server.storage, earlier });
    const id = page.store.state.open!;
    expect((await page.store.earlier(id)).map(({ at }) => at)).toEqual([0]);
    expect(page.errors).toHaveLength(earlier ? 1 : 0);
    page.store.goBack(id, 0);
    expect(heightOf(page.chart('main'))).toBe(0.1);
  }
});

test('earlier versions that make no sense are not offered, from a server or from the browser', async () => {
  const junk = [
    null,
    5,
    { at: 'a', value: layout('No time') },
    { value: layout('No time') },
    { at: 3, value: { version: 2 } },
    { at: 4 },
  ];
  const all = [...junk, { at: 7, value: layout('Good') }] as any;
  const [server, browser] = [layoutServer(), browserHere()];
  const page = device(server, browser, { ...server.storage, earlier: async () => all });
  expect((await page.store.earlier('a')).map(({ at }) => at)).toEqual([7]);
  const alone = pageOf(browser.tab());
  for (const [text, times] of [
    [JSON.stringify(all), [7]],
    ['{"at":1}', []],
    ['{', []],
    ['null', []],
  ] as const) {
    browser.all.set('earlier/a', text);
    expect(
      (await alone.store.earlier('a')).map(({ at }) => at),
      text,
    ).toEqual(times);
  }
});

test('the rule of a server: the same once more is no new change, and one without earlier versions works too', () => {
  const rows = new Map<string, LayoutRow>();
  applyLayouts({ rows }, [{ id: 'a', basedOn: 0, value: layout('A') }], 1);
  expect(applyLayouts({ rows }, [{ id: 'a', basedOn: 1, value: layout('A') }], 2)).toEqual([
    { id: 'a', rev: 1, value: layout('A'), at: 1 },
  ]);
  expect(applyLayouts({ rows }, [{ id: 'a', basedOn: 1, value: layout('B'), keep: true }], 3)).toMatchObject([
    { rev: 2 },
  ]);
  applyLayouts(
    { rows },
    [
      { id: 'b', basedOn: 0, value: layout('B') },
      { id: 'a', basedOn: 2, value: null },
    ],
    4,
  );
  applyLayouts({ rows }, [], 4 + 30 * DAY - 1);
  expect([...rows.keys()]).toEqual(['a', 'b']);
  applyLayouts({ rows }, [], 4 + 30 * DAY);
  // Nobody has touched it for a month either, but it is there.
  expect([...rows.keys()]).toEqual(['b']);
});

test('two ways back in one moment: no two earlier versions have the same time, by which a trader picks one', () => {
  const user = { rows: new Map<string, LayoutRow>(), earlier: new Map() };
  for (const [basedOn, name] of ['A', 'B', 'C', 'D'].entries()) {
    applyLayouts(user, [{ id: 'a', basedOn, value: layout(name), keep: true }], 5);
  }
  expect(user.earlier.get('a')).toEqual([{ at: 5, value: layout('C') }]);
});
