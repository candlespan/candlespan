import { expect, test } from 'vitest';
import type { SavedChart } from '../../../src/module-apis.ts';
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
  for (const { id } of store.state.layouts) {
    store.remove(id);
  }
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

test('what charts have kept before there were layouts is read once for each, however often something changes', () => {
  const reads: string[] = [];
  const browser = browserHere((name) => ({
    // As the storage gives it: each look at it reads all of it.
    get saved() {
      reads.push(name);
      return volume(name === 'main' ? 0.7 : 0.6);
    },
    last: null,
  }));
  const { store, chart } = pageOf(browser.tab());
  const [main, second] = [chart('main'), chart('second')];
  main.set({ layout: { levels: { width: 5 } } });
  const other = pageOf(browser.tab());
  reads.length = 0;
  for (const name of ['A', 'B', 'C']) {
    other.store.rename(store.state.open!, name);
  }
  expect(reads).toEqual([]);
  expect([store.state.layouts[0]!.name, heightOf(main), heightOf(second)]).toEqual(['C', 0.7, 0.6]);
  // A chart that comes later has its own.
  chart('third');
  expect(reads).toEqual(['third']);
});

test('what an open tab of the old page still writes comes along, until there is a layout', () => {
  let kept: SavedChart = { ...volume(0.3), person: { chartSettings: { grid: true } } };
  const { store, chart } = pageOf(browserHere(() => ({ saved: kept, last: null })).tab());
  store.last('main');
  kept = { ...volume(0.8), person: { chartSettings: { grid: true } } };
  const main = chart('main');
  expect(heightOf(main)).toBe(0.8);
  kept = { ...kept, person: { chartSettings: { grid: false } } };
  main.set({ layout: { levels: { width: 5 } } });
  expect(chart('second').own.saved.person).toEqual({ chartSettings: { grid: false } });
});

const drawn = (...keys: string[]) => ({ person: { drawings: { all: keys.map((key) => ({ key })) } } }) as SavedChart;
const drawnIn = ({ own }: { own: { saved: SavedChart } }) =>
  (own.saved.person as any).drawings.all.map(({ key }: { key: string }) => key).sort();

test('what waits for room is put together with what another tab has stored meanwhile', () => {
  const browser = browserHere();
  const [a, b] = [pageOf(browser.tab()), pageOf(browser.tab())];
  const [inA, inB] = [a.chart('main'), b.chart('main')];
  inA.set(drawn('x', 'y'));
  browser.on.isFull = true;
  inA.set(drawn('x', 'y', 'a'));
  inA.set(drawn('x', 'a'));
  expect(a.store.state.onlyOnThisPage).toBe(true);
  browser.on.isFull = false;
  inB.set(drawn('x', 'y', 'b'));
  // It shows that at once, and has its own as well.
  expect(drawnIn(inA)).toEqual(['a', 'b', 'x']);
  inA.set(volume(0.4));
  expect(a.store.state.onlyOnThisPage).toBe(false);
  for (const chart of [inA, inB, pageOf(browser.tab()).chart('main')]) {
    expect(drawnIn(chart)).toEqual(['a', 'b', 'x']);
  }
});

test('earlier versions and a removed layout that wait for room take nothing away from another tab', async () => {
  const clock = { now: 0 };
  const browser = browserHere();
  const a = pageOf(browser.tab(), clock);
  const inA = a.chart('main');
  inA.set({ layout: { volume: { height: 0.1 }, levels: { width: 1 } } });
  const id = a.store.state.open!;
  const b = pageOf(browser.tab(), clock);
  const inB = b.chart('main');
  // Each of them keeps another earlier version.
  browser.on.isFull = true;
  clock.now = 5 * HOUR;
  inA.set(volume(0.2));
  browser.on.isFull = false;
  clock.now = 6 * HOUR;
  inB.set({ layout: { levels: { width: 5 } } });
  b.store.goBack(id, 0);
  a.store.create('Second');
  const times = async (page: typeof a) => (await page.store.earlier(id)).map(({ at }) => at / HOUR);
  expect([await times(a), await times(b)]).toEqual(Array(2).fill([6, 0]));
  // Removed here while there is no room, and changed there: the change counts.
  browser.on.isFull = true;
  a.store.remove(id);
  browser.on.isFull = false;
  inB.set({ layout: { levels: { width: 7 } } });
  a.store.create('Third');
  expect(pageOf(browser.tab()).names()).toEqual([null, 'Second', 'Third']);
  // Removed there, and nothing new here.
  browser.on.isFull = true;
  a.store.rename(a.store.state.open!, 'Other');
  browser.on.isFull = false;
  b.store.remove(id);
  a.store.create('Fourth');
  expect(pageOf(browser.tab()).names()).toEqual(['Fourth', 'Other', 'Second']);
});

/** Two charts that `localSaved` has kept: each one has its settings and its place, and both have the same drawings. */
const drawings = ['x', 'y'].map((key) => ({ key, tool: 'line' }));
const keptBefore = (chart: string) => ({
  saved: {
    layout: { volume: { height: chart === 'main' ? 0.35 : 0.6 } },
    person: { drawings: { all: drawings } },
  } as SavedChart,
  last: { symbol: chart === 'main' ? 'OLD' : 'GOLD', interval: '4h' as const },
});

test('a first change of the settings: the drawings of before and the charts that come later stay', () => {
  const browser = browserHere(keptBefore);
  const main = pageOf(browser.tab()).chart('main');
  main.set(volume(0.5));
  const next = pageOf(browser.tab());
  const [again, late] = [next.chart('main'), next.chart('late')];
  expect([heightOf(again), again.own.saved.person]).toEqual([0.5, { drawings: { all: drawings } }]);
  expect(late.own.saved).toEqual(keptBefore('late').saved);
  expect(late.at).toEqual(keptBefore('late').last);
  // What it changes then goes on from there.
  late.set({ layout: { levels: { width: 5 } } });
  expect(pageOf(browser.tab()).chart('late').own.saved.layout).toEqual({
    volume: { height: 0.6 },
    levels: { width: 5 },
  });
  // Another layout has nothing of before.
  next.store.create('Empty', 'page');
  expect([heightOf(again), heightOf(late)]).toEqual([undefined, undefined]);
});

test('a first change of the person: the settings of before stay, with symbol and interval', () => {
  const browser = browserHere(keptBefore);
  const first = pageOf(browser.tab());
  const [main] = [first.chart('main'), first.chart('second')];
  main.set({ person: { drawings: { all: [drawings[0]] } } } as SavedChart);
  const next = pageOf(browser.tab());
  const both = [next.chart('main'), next.chart('second')];
  expect(both.map(heightOf)).toEqual([0.35, 0.6]);
  expect(both.map(({ at }) => at)).toEqual([keptBefore('main').last, keptBefore('second').last]);
  // A drawing that was removed does not come back.
  expect(both.map(({ own }) => own.saved.person)).toEqual(Array(2).fill({ drawings: { all: [drawings[0]] } }));
});

test('no room for the first layout: what the charts had before still counts on the next page', () => {
  const browser = browserHere(keptBefore);
  const here = browser.tab();
  const { write } = here.all;
  const on = { isFull: true };
  // There is room for a few characters.
  here.all.write = (name, text) => {
    if (on.isFull && (text?.length ?? 0) > 50) {
      throw new DOMException('full', 'QuotaExceededError');
    }
    write(name, text);
  };
  const page = pageOf(here);
  const main = page.chart('main');
  main.set(volume(0.5));
  const next = pageOf(browser.tab()).chart('main');
  expect([heightOf(next), next.at, next.own.saved.person]).toEqual([
    0.35,
    keptBefore('main').last,
    { drawings: { all: drawings } },
  ]);
  // With room it is stored after all, and the settings of before count in there.
  on.isFull = false;
  main.set({ layout: { levels: { width: 5 } } });
  const later = pageOf(browser.tab());
  expect([heightOf(later.chart('main')), heightOf(later.chart('late'))]).toEqual([0.5, 0.6]);
});

test('an empty layout as the first thing: what the charts had before is in one of its own', () => {
  const browser = browserHere(keptBefore);
  const { store, chart, names } = pageOf(browser.tab());
  const main = chart('main');
  store.create('Empty', 'page');
  expect([names(), heightOf(main)]).toEqual([[null, 'Empty'], undefined]);
  store.open(store.state.layouts[0]!.id);
  expect(heightOf(main)).toBe(0.35);
});

test('a deleted first layout does not bring back the settings of before, also when nothing is left of it', () => {
  const clock = { now: 0 };
  const browser = browserHere(keptBefore);
  const { store, chart } = pageOf(browser.tab(), clock);
  const main = chart('main');
  main.set(volume(0.5));
  store.remove(store.state.open!);
  clock.now = 31 * 24 * HOUR;
  main.set({ person: { chartSettings: { grid: false } } });
  expect([...browser.all.keys()].filter((name) => name.startsWith('row/'))).toEqual(['row/person']);
  expect(heightOf(pageOf(browser.tab(), clock).chart('main'))).toBe(undefined);
});

test('two tabs without a layout: the change of the second one goes into the first layout, which the other one has made', () => {
  const browser = browserHere(keptBefore);
  const [a, b] = [pageOf(browser.tab()), pageOf(browser.tab())];
  const [one, two, late] = [a.chart('main'), b.chart('main'), b.chart('late')];
  one.set(volume(0.5));
  expect([heightOf(two), b.store.state.open]).toEqual([0.35, null]);
  two.set({ layout: { levels: { width: 5 } } });
  expect([b.store.state.open, b.names()]).toEqual([a.store.state.open, [null]]);
  for (const each of [one, two, pageOf(browser.tab()).chart('main')]) {
    expect(each.own.saved.layout).toEqual({ volume: { height: 0.5 }, levels: { width: 5 } });
  }
  expect([two.at, heightOf(late)]).toEqual([keptBefore('main').last, 0.6]);
  // One that has deleted the only layout begins with a new one.
  b.store.remove(b.store.state.open!);
  two.set(volume(0.7));
  expect(b.names()).toEqual([null]);
  expect(b.store.state.open).not.toBe(a.store.state.open);
});

test('two tabs without a layout: a layout that the trader has made meanwhile for something else stays as it is', () => {
  const browser = browserHere();
  const [a, b, c] = [pageOf(browser.tab()), pageOf(browser.tab()), pageOf(browser.tab())];
  const [one, two, three] = [a.chart('main'), b.chart('main'), c.chart('main')];
  one.set(volume(0.3));
  const first = a.store.state.open;
  a.store.create('Portfolio');
  one.set(volume(0.8));
  two.set(volume(0.2));
  expect([b.store.state.open, heightOf(one), heightOf(two)]).toEqual([first, 0.8, 0.2]);
  // With a name the first one is for something too.
  a.store.rename(first!, 'Mine');
  three.set(volume(0.1));
  expect([c.names(), heightOf(two)]).toEqual([[null, 'Mine', 'Portfolio'], 0.2]);
});

test('two tabs without a layout: what the page stores of its own goes into one layout too', () => {
  const browser = browserHere();
  const [a, b] = [pageOf(browser.tab()), pageOf(browser.tab())];
  const [one, two] = [a.chart('main'), b.chart('main')];
  one.set(volume(0.5));
  b.store.setPage({ charts: 2 });
  expect([b.names(), a.store.page, heightOf(two)]).toEqual([[null], { charts: 2 }, 0.5]);
});

test('the second tab shows the first layout only when nothing is in use, and further changes count until then', () => {
  const browser = browserHere();
  const here = browser.tab();
  let free = () => {};
  const two = pageOf({ ...here, page: { watch: () => () => {}, whenFree: (run) => void (free = run) } }).chart('main');
  const one = pageOf(browser.tab()).chart('main');
  one.set(volume(0.5));
  two.set({ layout: { levels: { width: 5 } } });
  two.set({ layout: { levels: { width: 6 } } });
  expect(two.own).toMatchObject({ shown: 0, saved: { layout: { levels: { width: 6 } } } });
  free();
  for (const each of [one, two]) {
    expect(each.own.saved.layout).toEqual({ volume: { height: 0.5 }, levels: { width: 6 } });
  }
});

test('another tab without a layout keeps its settings on the screen when the person changes', () => {
  const browser = browserHere(keptBefore);
  const [a, b] = [pageOf(browser.tab()).chart('main'), pageOf(browser.tab()).chart('main')];
  a.set(volume(0.5));
  a.set({ person: { chartSettings: { grid: false } } });
  expect(b.own.saved).toEqual({
    layout: { volume: { height: 0.35 } },
    person: { drawings: { all: drawings }, chartSettings: { grid: false } },
  });
});

test('one of a newer version is in the list and cannot be opened, and junk is not there', () => {
  const browser = browserHere();
  const put = (id: string, value: unknown) => browser.all.set(`row/${id}`, JSON.stringify({ value, at: 1 }));
  put('new', { version: 2, name: 'Next', charts: [] });
  for (const [i, junk] of [5, 'a', [], {}, { version: 1 }, { version: 1, name: 3, charts: {} }].entries()) {
    put(`junk${i}`, junk);
  }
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
