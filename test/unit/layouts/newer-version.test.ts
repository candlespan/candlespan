// A newer version of the page has stored a layout, or what belongs to the person. This one can neither read nor change it.
import { expect, test } from 'vitest';
import type { LayoutStorage } from '../../../src/layouts/types.ts';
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

const NEWER = { version: 2, name: 'Next', charts: [{ is: 'main', volume: 0.5 }] };
const PERSON = { version: 2, settings: [{ of: 'drawings', all: ['mine'] }] };
const NOT_SAVED = { saving: 'waiting', problem: { text: 'Needs a newer version of this page' } };
const SAVED = { saving: 'saved', problem: null };
const grid = (grid: boolean) => ({ person: { chartSettings: { grid } } }) as SavedChart;
const row = (value: unknown, more = {}) => JSON.stringify({ value, at: 1, ...more });

/** A page with an open layout, and another tab, which writes as a newer version does. */
function setup(before?: Parameters<typeof browserHere>[0]) {
  const browser = browserHere(before);
  const page = pageOf(browser.tab());
  const main = page.chart('main');
  main.set(volume(0.4));
  const id = page.store.state.open!;
  const { write } = browser.tab().all;
  const stored = (name = id) => JSON.parse(browser.all.get(`row/${name}`)!).value;
  return { ...page, browser, main, id, write, stored };
}

test('the open layout: a change stays on this page and says so, and nothing is written over', () => {
  const { store, main, id, write, stored, browser } = setup();
  write(`row/${id}`, row(NEWER));
  expect([heightOf(main), store.state]).toMatchObject([0.4, SAVED]);
  main.set(volume(0.6));
  main.set({ layout: { levels: { width: 5 } } });
  store.rename(id, 'Mine');
  store.setAlways(id, 'GOLD');
  store.setPage({ charts: 2 });
  store.remove(id);
  store.goBack(id, 1);
  // Another tab stores something else.
  write('row/other', row({ version: 1, name: 'Other', charts: {} }));
  expect([stored(), store.page, main.own.saved.layout]).toEqual([
    NEWER,
    { charts: 2 },
    { volume: { height: 0.6 }, levels: { width: 5 } },
  ]);
  expect(store.state).toMatchObject({ open: id, ...NOT_SAVED });
  // A copy has all of it.
  const copy = store.create('Copy');
  expect(store.state).toMatchObject({ open: copy, ...SAVED });
  expect(heightOf(pageOf(browser.tab()).chart('main'))).toBe(0.6);
  expect(stored()).toEqual(NEWER);
});

test('what belongs to the person: a change stays on the screen, also in another layout', () => {
  const { store, main, chart, write, stored } = setup();
  const second = chart('second');
  main.set(grid(true));
  write('row/person', row(PERSON));
  expect(store.state).toMatchObject(SAVED);
  main.set(grid(false));
  expect([stored('person'), main.own.saved.person, second.own.saved.person]).toEqual([
    PERSON,
    ...Array(2).fill(expect.objectContaining(grid(false).person)),
  ]);
  store.create('Empty', 'page');
  expect(main.own.saved.person).toMatchObject(grid(false).person!);
  expect(store.state).toMatchObject(NOT_SAVED);
});

test('drawings from before there were layouts do not go into it', async () => {
  const before = () => ({ saved: { person: { drawings: { all: [{ key: 'a' }] } } }, last: null });
  const server = layoutServer();
  server.rows.set('person', { id: 'person', rev: 1, value: PERSON, at: 1 });
  const browser = browserHere(before);
  const { chart, after } = device(server, browser);
  await settled();
  chart('main').set(volume(0.4));
  await after(2000);
  expect(JSON.parse(browser.all.get('row/person')!).value).toEqual(PERSON);
  expect(server.rows.get('person')).toMatchObject({ rev: 1, value: PERSON });
});

test('"Undo" of a layout that a newer version has gone on with changes nothing', () => {
  const { store, main, id, write, stored } = setup();
  store.create('Second');
  main.set(volume(0.7));
  store.open(id);
  store.remove(id);
  const { open } = store.state;
  write(`row/${id}`, row(NEWER));
  store.undo();
  expect([stored(), store.state.open, heightOf(main)]).toEqual([NEWER, open, 0.7]);
});

test('a change that waits for room does not go over it either', () => {
  const { store, main, browser, id, write, stored } = setup();
  browser.on.isFull = true;
  main.set(volume(0.6));
  expect(store.state.onlyOnThisPage).toBe(true);
  browser.on.isFull = false;
  write(`row/${id}`, row(NEWER));
  main.set(grid(false));
  expect([stored(), heightOf(main), stored('person').settings]).toEqual([NEWER, 0.6, grid(false).person]);
  expect(store.state).toMatchObject({ onlyOnThisPage: false, ...NOT_SAVED });
});

test('one of the server that waits for room gives way to what a tab has stored, and is no change of here', async () => {
  const server = layoutServer();
  const browser = browserHere();
  const { store, chart, after } = device(server, browser);
  const main = chart('main');
  main.set(volume(0.4));
  await after(2000);
  const id = store.state.open!;
  browser.on.isFull = true;
  server.rows.set(id, { id, rev: 2, value: NEWER, at: 2 });
  server.tell();
  await settled();
  browser.on.isFull = false;
  const next = { ...NEWER, name: 'Later' };
  browser.tab().all.write(`row/${id}`, row(next, { rev: 3 }));
  await settled();
  expect(JSON.parse(browser.all.get(`row/${id}`)!).value).toEqual(next);
  expect(store.state).toMatchObject(SAVED);
});

test('the server has one of a newer version: what was changed here stays here, and is not sent again and again', async () => {
  const server = layoutServer();
  const browser = browserHere();
  const { store, chart, after } = device(server, browser);
  const main = chart('main');
  main.set(volume(0.4));
  main.set(grid(true));
  await after(2000);
  const id = store.state.open!;
  const here = () => JSON.parse(browser.all.get(`row/${id}`)!).value.charts.main?.settings;
  main.set(volume(0.6));
  main.set(grid(false));
  server.rows.set(id, { id, rev: 2, value: NEWER, at: 2 });
  server.rows.set('person', { id: 'person', rev: 2, value: PERSON, at: 2 });
  await after(2000);
  const { saves } = server.on;
  await after(20_000);
  expect(server.on.saves).toBe(saves);
  expect(store.state).toMatchObject(NOT_SAVED);
  expect([here(), await store.flush()]).toEqual([volume(0.6).layout, 2]);
  // The same after a load, and after the next change.
  server.tell();
  await after(2000);
  main.set(volume(0.7));
  await after(2000);
  expect([here(), heightOf(main)]).toEqual([volume(0.7).layout, 0.7]);
  expect([server.rows.get(id), server.rows.get('person')]).toMatchObject([
    { rev: 2, value: NEWER },
    { rev: 2, value: PERSON },
  ]);
  expect(store.state).toMatchObject(NOT_SAVED);
});

test('one that nobody has changed here comes from the server as it is, and goes when it was deleted there', async () => {
  const server = layoutServer();
  const browser = browserHere();
  const { store, chart, after } = device(server, browser);
  chart('main').set(volume(0.4));
  await after(2000);
  const id = store.state.open!;
  const stored = () => JSON.parse(browser.all.get(`row/${id}`)!);
  for (const [rev, value] of [
    [2, NEWER],
    [3, { ...NEWER, charts: [] }],
    [4, null],
  ] as const) {
    server.rows.set(id, { id, rev, value, at: rev });
    server.tell();
    await after(1000);
    expect(stored()).toEqual({ value, at: rev, rev });
    expect(store.state).toMatchObject(SAVED);
  }
  // One that was deleted here comes back when a newer version has changed it.
  const next = store.create('Second');
  await after(2000);
  store.remove(next);
  server.rows.set(next, { id: next, rev: 2, value: NEWER, at: 9 });
  await after(2000);
  expect(JSON.parse(browser.all.get(`row/${next}`)!).value).toEqual(NEWER);
  expect(store.state.layouts).toMatchObject([{ id: next, isNewer: true }]);
});

test('what a tab of a newer version has not sent yet waits for that tab, whatever the server has', async () => {
  const server = layoutServer();
  const browser = browserHere();
  const sent: string[] = [];
  const storage: LayoutStorage = {
    ...server.storage,
    save: (changes, call) => (sent.push(...changes.map(({ id }) => id)), server.storage.save(changes, call)),
  };
  const { store, after } = device(server, browser, storage);
  await settled();
  const rows = {
    a: row(NEWER, { rev: 1, base: { version: 1, name: 'A', charts: {} } }),
    b: row({ ...NEWER, name: 'B' }),
  };
  const { write } = browser.tab().all;
  for (const [id, text] of Object.entries(rows)) {
    write(`row/${id}`, text);
  }
  for (const [id, rev] of [
    ['a', 2],
    ['b', 1],
  ] as const) {
    server.rows.set(id, { id, rev, value: { version: 1, name: 'Theirs', charts: {} }, at: 2 });
  }
  server.tell();
  await after(10_000);
  expect([sent, Object.keys(rows).map((id) => browser.all.get(`row/${id}`))]).toEqual([[], Object.values(rows)]);
  // So nobody deletes the data of this browser at a sign out.
  expect(await store.flush()).toBe(2);
  expect(store.state).toMatchObject(NOT_SAVED);
});

test('`flush` counts what is only on this page, once for each layout and once for the person', async () => {
  const server = layoutServer();
  const browser = browserHere();
  const { store, chart } = device(server, browser);
  const main = chart('main');
  await store.ready();
  main.set(volume(0.4));
  expect(await store.flush()).toBe(0);
  const id = store.state.open!;
  const { write } = browser.tab().all;
  const newer = { rev: 2, value: NEWER, at: 1 };
  server.rows.set(id, { id, ...newer });
  write(`row/${id}`, JSON.stringify(newer));
  expect(await store.flush()).toBe(0);
  main.set(volume(0.6));
  expect(store.state).toMatchObject(NOT_SAVED);
  expect(await store.flush()).toBe(1);
  write('row/person', row(PERSON, { rev: 1 }));
  main.set(grid(false));
  expect(await store.flush()).toBe(2);
  // The newer tab has changed it again and not sent it: that is the same layout.
  write(`row/${id}`, JSON.stringify({ ...newer, base: { ...NEWER, name: 'Before' } }));
  expect(await store.flush()).toBe(2);
});

test('without a server `flush` counts what is only on this page too', async () => {
  const { store, main, id, write } = setup();
  main.set(volume(0.5));
  expect(await store.flush()).toBe(0);
  write(`row/${id}`, row(NEWER));
  main.set(volume(0.6));
  expect(await store.flush()).toBe(1);
});

test('a change that could not be stored still counts when the layout is removed since, and the next one stores both', async () => {
  const server = layoutServer();
  const { store, chart, after } = device(server);
  const main = chart('main');
  main.set(volume(0.4));
  await after(2000);
  const id = store.state.open!;
  server.rows.set(id, { id, rev: 2, value: NEWER, at: 2 });
  server.tell();
  await settled();
  main.set(volume(0.6));
  server.rows.set(id, { id, rev: 3, value: null, at: 3 });
  server.tell();
  await settled();
  expect([await store.flush(), heightOf(main)]).toEqual([1, 0.6]);
  expect(store.state).toMatchObject(NOT_SAVED);
  main.set({ layout: { levels: { width: 5 } } });
  expect(await store.flush()).toBe(0);
  expect(store.state).toMatchObject(SAVED);
  expect(stored(server)).toEqual([{ volume: { height: 0.6 }, levels: { width: 5 } }]);
  // From here on there is nothing left of it. The same once there is one again that this page can show.
  server.rows.set(id, { id, rev: 5, value: NEWER, at: 5 });
  server.tell();
  await settled();
  main.set(volume(0.7));
  expect(await store.flush()).toBe(1);
  server.rows.set(id, { id, rev: 6, value: { version: 1, name: null, charts: {} }, at: 6 });
  server.tell();
  await settled();
  expect(await store.flush()).toBe(0);
  server.rows.set(id, { id, rev: 9, value: null, at: 9 });
  server.tell();
  await settled();
  expect(await store.flush()).toBe(0);
});

test('while something is in use on the page, the change is still on the screen, and still counts', async () => {
  const browser = browserHere();
  let free = () => {};
  const page = { watch: () => () => {}, whenFree: (run: () => void) => void (free = run) };
  const { store, chart } = pageOf({ ...browser.tab(), page });
  const main = chart('main');
  main.set(volume(0.4));
  const id = store.state.open!;
  const { write } = browser.tab().all;
  const own = browser.all.get(`row/${id}`)!;
  write(`row/${id}`, row(NEWER));
  free();
  main.set(volume(0.6));
  write(`row/${id}`, own);
  write(`row/${id}`, row(null));
  free();
  expect([heightOf(main), await store.flush(), store.state]).toMatchObject([0.6, 1, NOT_SAVED]);
  // The same one again, and the page takes it.
  write(`row/${id}`, own);
  free();
  write(`row/${id}`, row(null));
  free();
  expect([heightOf(main), await store.flush(), store.state]).toMatchObject([0.4, 0, SAVED]);
});

test('a version that is no number is none of a newer page, whatever it is', () => {
  const browser = browserHere();
  for (const [name, version] of [
    ['person', { toString: null }],
    ['a', { valueOf: null, toString: null }],
    ['b', [2]],
  ] as const) {
    browser.all.set(`row/${name}`, row({ version, settings: {} }));
  }
  expect(pageOf(browser.tab()).store.state).toMatchObject({ layouts: [], ...SAVED });
});
