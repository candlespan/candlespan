import { expect, test } from 'vitest';
import { browserHere, heightOf, pageOf, volume } from '../../helpers/layouts-here.ts';

const HOUR = 3_600_000;

test('the first change makes a layout with all charts, and a page that opens later begins with it', () => {
  const browser = browserHere();
  const { store, chart, names } = pageOf(browser.tab());
  const [main, other] = [chart('main'), chart('other', 'ACME', '1D')];
  expect(store.state).toMatchObject({ layouts: [], open: null, savedAt: null });
  main.set(volume(0.4));
  expect(names()).toEqual([null]);
  expect(store.state.open).toBe(store.state.layouts[0]!.id);
  other.go({ interval: '1W' });

  const next = pageOf(browser.tab());
  expect(next.store.last('main')).toEqual({ symbol: 'ACME', interval: '1h' });
  expect(next.store.last('other')).toEqual({ symbol: 'ACME', interval: '1W' });
  expect(heightOf(next.chart('main'))).toBe(0.4);
});

test('a trader who has only looked around is at the same place after a reload', () => {
  const tab = browserHere().tab();
  const { store, chart } = pageOf(tab);
  expect(store.last('main')).toBeNull();
  const main = chart('main');
  main.go({ symbol: 'ZETA', interval: '1D' });
  expect(store.state.layouts).toEqual([]);
  expect(pageOf(tab).store.last('main')).toEqual({ symbol: 'ZETA', interval: '1D' });

  // The first layout takes it over, and what is seen in there does not count without it.
  main.set(volume(0.4));
  main.go({ interval: '5m' });
  expect(pageOf(tab).store.last('main')).toEqual({ symbol: 'ZETA', interval: '5m' });
  store.remove(store.state.open!);
  main.go({ interval: '1h' });
  expect([store.state.open, pageOf(tab).store.last('main')]).toEqual([null, { symbol: 'ZETA', interval: '1h' }]);
});

test('a layout that another tab removes: after a reload the chart is where it was last, and not where it was before it', () => {
  const browser = browserHere();
  const tab = browser.tab();
  const { store, chart } = pageOf(tab);
  const main = chart('main');
  main.go({ symbol: 'ZETA' });
  main.set(volume(0.4));
  main.go({ symbol: 'LATER' });
  const other = pageOf(browser.tab()).store;
  other.remove(other.state.open!);
  store.destroy();
  expect(pageOf(tab).store.last('main')?.symbol).toBe('LATER');
});

test('another layout: its settings and its interval, and the symbol on the screen stays', () => {
  const { store, chart } = pageOf(browserHere().tab());
  const main = chart('main');
  main.set(volume(0.4));
  const first = store.state.open!;
  const second = store.create('Scalping');
  expect(heightOf(main)).toBe(0.4);
  main.set(volume(0.2));
  main.go({ symbol: 'ZETA', interval: '1m' });

  store.open(first);
  expect([heightOf(main), main.at]).toEqual([0.4, { symbol: 'ZETA', interval: '1h' }]);
  store.setAlways(second, 'ACME');
  store.open(second);
  expect([heightOf(main), main.at]).toEqual([0.2, { symbol: 'ACME', interval: '1m' }]);
  expect(store.last('main')?.symbol).toBe('ACME');
});

test('of several charts only one that is out of the link comes back with a symbol of its own', () => {
  const { store, chart } = pageOf(browserHere().tab());
  const [main, alone] = [chart('main'), chart('alone', 'GOLD', '1D', false)];
  main.set(volume(0.4));
  const first = store.state.open!;
  store.create('Second');
  main.go({ symbol: 'ZETA' });
  alone.go({ symbol: 'OIL' });
  store.open(first);
  expect([main.at.symbol, alone.at.symbol]).toEqual(['ZETA', 'GOLD']);
});

test('after a reload "Always open with" is for the charts that share their symbol, and one on its own keeps what it had', () => {
  const tab = browserHere().tab();
  const { store, chart } = pageOf(tab);
  const [main, alone] = [chart('main'), chart('alone', 'GOLD', '1D', false)];
  main.set({ layout: { linked: { symbol: true } } });
  alone.set({ layout: { linked: { symbol: false } } });
  store.setAlways(store.state.open!, 'OIL');

  const next = pageOf(tab);
  expect([next.store.last('main')!.symbol, next.store.last('alone')!.symbol]).toEqual(['OIL', 'GOLD']);
  // The place that is written down now is the one that comes back later.
  next.chart('main');
  next.chart('alone', 'ACME', '1D', false).go({ interval: '1h' });
  expect(pageOf(tab).store.last('alone')).toEqual({ symbol: 'GOLD', interval: '1h' });
});

test('the only chart of a layout has nobody to share with, so "Always open with" counts', () => {
  const tab = browserHere().tab();
  const { store, chart } = pageOf(tab);
  chart('main', 'GOLD', '1h', false).set({ layout: { linked: { symbol: false } } });
  store.setAlways(store.state.open!, 'OIL');
  expect(pageOf(tab).store.last('main')!.symbol).toBe('OIL');
});

test('an empty one is as the page has set up the charts, and looking around writes nothing for others', () => {
  const browser = browserHere();
  const { store, chart } = pageOf(browser.tab());
  const main = chart('main');
  main.set(volume(0.4));
  store.setPage({ charts: 4 });
  store.create('Empty', 'page');
  expect([heightOf(main), store.page]).toEqual([undefined, { charts: 4 }]);
  const before = [...browser.all];
  main.go({ interval: '5m', symbol: 'ZETA' });
  expect([...browser.all]).toEqual(before);
});

test('deleting the open one opens the one before it, and "Undo" brings it back until the next change', () => {
  const { store, chart, names } = pageOf(browserHere().tab());
  const main = chart('main');
  main.set(volume(0.1));
  store.rename(store.state.open!, 'A');
  main.set(volume(0.1));
  store.create('B');
  main.set(volume(0.2));
  store.create('C');
  main.set(volume(0.3));
  const c = store.state.open!;
  store.remove(c);
  expect([names(), heightOf(main), store.state.canUndo]).toEqual([['A', 'B'], 0.2, { is: 'removed', name: 'C' }]);
  store.undo();
  expect([names(), heightOf(main), store.state.open, store.state.canUndo]).toEqual([['A', 'B', 'C'], 0.3, c, null]);

  store.remove(c);
  main.set(volume(0.25));
  store.undo();
  expect(names()).toEqual(['A', 'B']);
  for (const { id } of store.state.layouts) store.remove(id);
  expect([store.state.open, names()]).toEqual([null, []]);
  // The chart stays as it is, and the next change makes a new one.
  main.set(volume(0.5));
  expect([names(), heightOf(main)]).toEqual([[null], 0.5]);
});

test('the colors of a person go to the other charts, and count in every layout', () => {
  const { store, chart } = pageOf(browserHere().tab());
  const [main, other] = [chart('main'), chart('other')];
  main.set({ person: { chartSettings: { grid: false } } });
  expect(other.own.saved.person).toEqual({ chartSettings: { grid: false } });
  expect(store.state.layouts).toEqual([]);
  other.set(volume(0.4));
  store.create('Empty', 'page');
  expect([main.own.saved.person, heightOf(other)]).toEqual([{ chartSettings: { grid: false } }, undefined]);
});

test('two tabs change one layout: both changes stay, and each one shows what the other has made', () => {
  const browser = browserHere();
  const a = pageOf(browser.tab());
  const inA = a.chart('main');
  inA.set({ layout: { volume: { height: 0.4 }, levels: { width: 1 } } });
  const b = pageOf(browser.tab());
  const inB = b.chart('main');
  inA.set({ layout: { levels: { width: 5 } } });
  inB.set({ layout: { volume: { height: 0.1 } } });
  expect([inA, inB].map(({ own }) => own.saved.layout)).toEqual(
    Array(2).fill({ volume: { height: 0.1 }, levels: { width: 5 } }),
  );
  const c = pageOf(browser.tab()).chart('main');
  expect(c.own.saved.layout).toEqual({ volume: { height: 0.1 }, levels: { width: 5 } });
  b.store.create('Second');
  expect(a.names()).toEqual([null, 'Second']);
  // Removed there: it stays on the screen here, and the next change stores it again.
  const first = a.store.state.open!;
  b.store.remove(first);
  expect(a.names()).toEqual(['Second']);
  inA.set({ layout: { levels: { width: 6 } } });
  expect(a.names()).toEqual([null, 'Second']);
  expect(inA.own.saved.layout).toEqual({ volume: { height: 0.1 }, levels: { width: 6 } });
});

test('earlier versions: the state from before each longer pause, seven of them, and a way back with "Undo"', async () => {
  const clock = { now: 0 };
  const { store, chart } = pageOf(browserHere().tab(), clock);
  const main = chart('main');
  for (let day = 1; day <= 9; day++) {
    clock.now = day * 24 * HOUR;
    main.set(volume(day / 10));
    clock.now += HOUR;
    main.set(volume(day / 10 + 0.01));
  }
  const id = store.state.open!;
  const all = await store.earlier(id);
  expect(all.map(({ at }) => at / HOUR)).toEqual([8, 7, 6, 5, 4, 3, 2].map((day) => day * 24 + 1));
  store.goBack(id, all[1]!.at);
  expect(heightOf(main)).toBe(0.71);
  expect(store.state.canUndo?.is).toBe('went-back');
  store.undo();
  expect(heightOf(main)).toBe(0.91);
  // Also without "Undo" nothing is lost: what was there is one of them.
  store.goBack(id, all[1]!.at);
  expect((await store.earlier(id))[0]!.value.charts.main!.settings).toEqual({ volume: { height: 0.91 } });
});

test('a browser that takes nothing: it works on this page, says so, and stores it as soon as it can', () => {
  const browser = browserHere();
  browser.on.isFull = true;
  const { store, chart } = pageOf(browser.tab());
  const main = chart('main');
  main.set(volume(0.4));
  expect([store.state.layouts.length, store.state.onlyOnThisPage]).toEqual([1, true]);
  browser.on.isFull = false;
  main.set({ person: { chartSettings: { grid: false } } });
  expect(store.state.onlyOnThisPage).toBe(false);
  expect(heightOf(pageOf(browser.tab()).chart('main'))).toBe(0.4);
});

test('what a chart has kept before there were layouts is the start, until there is one', () => {
  const kept = { saved: volume(0.7), last: { symbol: 'OLD', interval: '4h' as const } };
  const browser = browserHere(() => kept);
  const { store, chart } = pageOf(browser.tab());
  const main = chart('main');
  expect([main.at, heightOf(main)]).toEqual([{ symbol: 'OLD', interval: '4h' }, 0.7]);
  main.set({ layout: { levels: { width: 5 } } });
  main.go({ symbol: 'ZETA' });
  store.remove(store.state.open!);
  const next = pageOf(browser.tab()).chart('main');
  expect([next.at.symbol, heightOf(next)]).toEqual(['ZETA', undefined]);
});

test('one of a newer version is in the list and cannot be opened, and junk is not there', () => {
  const browser = browserHere();
  const put = (id: string, value: unknown) => browser.all.set(`row/${id}`, JSON.stringify({ value, at: 1 }));
  put('new', { version: 2, name: 'Next', charts: [] });
  for (const [i, junk] of [5, 'a', [], {}, { version: 1 }, { version: 1, name: 3, charts: {} }].entries())
    put(`junk${i}`, junk);
  browser.all.set('row/broken', '{');
  const { store, chart } = pageOf(browser.tab());
  chart('main');
  expect(store.state.layouts).toEqual([{ id: 'new', name: 'Next', always: null, isNewer: true }]);
  expect(store.state.open).toBe(null);
  store.open('new');
  store.rename('new', 'Mine');
  store.remove('new');
  expect(store.state.layouts[0]!.name).toBe('Next');
});
