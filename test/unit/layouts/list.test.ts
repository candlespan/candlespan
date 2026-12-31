// What a page or the menu does with the layouts of a trader, one after the other.
import { expect, test, vi } from 'vitest';
import type { LayoutsState } from '../../../src/layouts/types.ts';
import { browserHere, device, heightOf, layoutServer, pageOf, settled, volume } from '../../helpers/layouts-here.ts';

const row = (value: unknown, at = 1) => JSON.stringify({ value, at });
const layout = (name: string | null, more = {}) => ({ version: 1, name, charts: {}, ...more });

/** Two layouts, "A" with a height of 0.1 and "B" with 0.2, which is open. */
function two(browser = browserHere(), clock = { now: 1 }) {
  const page = pageOf(browser.tab(), clock);
  const main = page.chart('main');
  main.set(volume(0.1));
  const a = page.store.state.open!;
  page.store.rename(a, 'A');
  clock.now++;
  const b = page.store.create('B');
  main.set(volume(0.2));
  return { ...page, main, a, b, browser, clock };
}

test('a page that opens again has the layout that was open in it, not the newest one', () => {
  const { store, a, browser } = two();
  store.open(a);
  const next = pageOf(browser.tab());
  expect(next.store.state.open).toBe(a);
  expect(heightOf(next.chart('main'))).toBe(0.1);
});

test('without a place of its own a page opens the layout that was stored last', () => {
  const browser = browserHere();
  for (const [id, at] of [
    ['a', 1],
    ['b', 7],
    ['c', 3],
  ] as const) {
    browser.all.set(`row/${id}`, row(layout(id), at));
  }
  const { store } = pageOf(browser.tab());
  expect([store.state.open, store.state.savedAt]).toEqual(['b', 7]);
});

test('the list is by name, and those of one name always in the same order', () => {
  const browser = browserHere();
  for (const [id, name] of [
    ['z', 'Same'],
    ['1', 'b'],
    ['x', 'Same'],
    ['y', 'Same'],
    ['2', null],
    ['3', 'a'],
  ] as const) {
    browser.all.set(`row/${id}`, row(layout(name)));
  }
  expect(pageOf(browser.tab()).store.state.layouts.map(({ id }) => id)).toEqual(['2', '3', '1', 'x', 'y', 'z']);
});

test('a change of one that is not open goes there, and the open one keeps its name and its settings', () => {
  const { store, main, a, b, browser, names } = two();
  store.rename(a, 'First');
  store.setAlways(a, 'GOLD');
  expect(store.last('main')!.symbol).toBe('ACME');
  main.set(volume(0.3));
  expect(names()).toEqual(['B', 'First']);
  expect([store.state.open, heightOf(main), store.last('main')!.symbol]).toEqual([b, 0.3, 'ACME']);
  expect(JSON.parse(browser.all.get(`row/${a}`)!).value).toMatchObject({
    name: 'First',
    always: 'GOLD',
    charts: { main: { settings: volume(0.1).layout } },
  });
});

test('"Always open with" can be taken back, and says nothing about a chart that was never there', () => {
  const { store, b } = two();
  store.setAlways(b, 'GOLD');
  expect([store.last('main')!.symbol, store.last('never')]).toEqual(['GOLD', null]);
  store.setAlways(b, null);
  expect([store.last('main')!.symbol, store.state.layouts.map(({ always }) => always)]).toEqual(['ACME', [null, null]]);
});

test.each([[5], [{}], [['X']], ['']])(
  'a stored "always" that is no symbol, %j: the chart keeps its own, and the layout stays',
  (always) => {
    const browser = browserHere();
    const { store, chart } = pageOf(browser.tab());
    const main = chart('main');
    main.set(volume(0.4));
    const id = store.state.open!;
    const name = `row/${id}`;
    const row = JSON.parse(browser.all.get(name)!);
    browser.all.set(name, JSON.stringify({ ...row, value: { ...row.value, always } }));

    const next = pageOf(browser.tab());
    expect(next.store.last('main')).toEqual({ symbol: 'ACME', interval: '1h' });
    expect(next.store.state.layouts).toMatchObject([{ id, always: null }]);
    const later = next.chart('main');
    next.store.create('Other');
    later.go({ symbol: 'ZETA' });
    next.store.open(id);
    expect([later.at.symbol, heightOf(later)]).toEqual(['ZETA', 0.4]);
  },
);

test('deleting one that is not open leaves the charts alone, and so does "Undo"', () => {
  const { store, main, a, b, names } = two();
  main.own.shown = 0;
  store.remove(a);
  expect([names(), store.state.open]).toEqual([['B'], b]);
  store.undo();
  expect([names(), store.state.open, heightOf(main), main.own.shown]).toEqual([['A', 'B'], b, 0.2, 0]);
});

test('a way back in one that is not open leaves the charts alone too', async () => {
  const { store, main, a, b, clock } = two();
  store.open(a);
  clock.now = 10 * 3_600_000;
  main.set(volume(0.5));
  store.open(b);
  const [before] = await store.earlier(a);
  // What nobody has kept, or of a layout that is not there: nothing happens.
  store.goBack(a, 12345);
  store.goBack('nobody', before!.at);
  expect(store.state.canUndo).toBe(null);
  store.goBack(a, before!.at);
  expect([store.state.open, heightOf(main)]).toEqual([b, 0.2]);
  store.undo();
  expect([store.state.open, heightOf(main)]).toEqual([b, 0.2]);
  store.open(a);
  expect(heightOf(main)).toBe(0.5);
});

test('a page that has just opened and deletes its layout goes on with one that it can open', () => {
  const browser = browserHere();
  browser.all.set('row/newer', row({ version: 2, name: 'A newer one' }));
  browser.all.set('row/other', row(layout('Other')));
  browser.all.set('row/open', row(layout('Open'), 5));
  const { store } = pageOf(browser.tab());
  expect(store.state.open).toBe('open');
  store.remove('open');
  expect(store.state.open).toBe('other');
});

test('a copy has also the charts that this page does not show now, and what the page has stored', () => {
  const browser = browserHere();
  const { store, chart } = pageOf(browser.tab());
  const [main, second] = [chart('main'), chart('second', 'GOLD', '1D')];
  main.set(volume(0.1));
  second.set(volume(0.2));
  store.setPage({ charts: 2 });
  second.leave();
  const id = store.create('Copy');
  store.open(store.state.layouts.find((each) => each.id !== id)!.id);
  store.open(id);
  expect(store.page).toEqual({ charts: 2 });
  expect([store.last('second')?.symbol, heightOf(chart('second')), heightOf(main)]).toEqual(['GOLD', 0.2, 0.1]);
});

test('a page can create the first layout, or store something of its own before there is one', () => {
  const first = pageOf(browserHere().tab());
  expect(first.store.page).toBe(null);
  first.chart('main');
  first.store.create('Mine');
  expect([first.names(), first.store.page]).toEqual([['Mine'], null]);

  const { store, chart, names } = pageOf(browserHere().tab());
  chart('main');
  store.setPage({ charts: 4 });
  store.setPage({ charts: 2 });
  expect([names(), store.page]).toEqual([[null], { charts: 2 }]);
});

test('a single chart keeps its symbol also when it is out of the link', () => {
  const { store, chart } = pageOf(browserHere().tab());
  const main = chart('main', 'ACME', '1h', false);
  main.set(volume(0.1));
  const first = store.state.open!;
  store.create('Second');
  main.go({ symbol: 'ZETA' });
  store.open(first);
  expect(main.at.symbol).toBe('ZETA');
});

test('two charts with one name would overwrite each other', () => {
  const { store, chart } = pageOf(browserHere().tab());
  chart('main');
  expect(() => chart('main')).toThrow('layouts: two charts have the name "main"');
  expect(store.state.layouts).toEqual([]);
});

test('opening one that is not there, or the open one, changes nothing', () => {
  const { store, main, a, b } = two();
  store.remove(a);
  main.own.shown = 0;
  for (const id of ['nobody', 'person', a, b]) {
    store.open(id);
  }
  expect([store.state.open, main.own.shown, store.state.canUndo]).toEqual([b, 0, { is: 'removed', name: 'A' }]);
});

test('a name that is the same again is no change', () => {
  const { store, a, clock } = two();
  clock.now = 99;
  store.rename(a, 'A');
  expect(store.state.savedAt).toBe(2);
});

test('a listener hears the state now and after each thing that is done, until it ends', () => {
  const { store, main, a, b } = two();
  const heard: LayoutsState[] = [];
  const end = store.watch(() => heard.push(store.state));
  expect(heard).toHaveLength(1);
  const open = () => heard.at(-1)!.open;
  store.open(a);
  expect(open()).toBe(a);
  const c = store.create('C');
  expect(open()).toBe(c);
  store.rename(c, 'D');
  expect(heard.at(-1)!.layouts.map(({ name }) => name)).toEqual(['A', 'B', 'D']);
  store.remove(c);
  expect(open()).toBe(a);
  store.undo();
  expect(open()).toBe(c);
  store.open(b);
  const before = heard.length;
  end();
  main.set(volume(0.9));
  expect(heard).toHaveLength(before);
});

test('a listener that throws is told and stops no other one, and one that has ended meanwhile is not called', () => {
  const server = layoutServer();
  const { store, errors, chart } = device(server);
  let isBad = false;
  let endOther: (() => void) | undefined;
  store.watch(() => {
    if (isBad) {
      throw new Error('mine');
    }
    endOther?.();
  });
  const other = vi.fn();
  const end = store.watch(other);
  const last = vi.fn();
  store.watch(last);
  isBad = true;
  chart('main').set({ person: { chartSettings: { grid: false } } });
  expect([errors.length, other.mock.calls.length, last.mock.calls.length]).toEqual([1, 2, 2]);
  isBad = false;
  endOther = end;
  chart('second').set({ person: { chartSettings: { grid: true } } });
  expect([other.mock.calls.length, last.mock.calls.length]).toEqual([2, 3]);
});

test('a chart gets something only when it is something else', () => {
  const browser = browserHere();
  const [a, b] = [pageOf(browser.tab()), pageOf(browser.tab())];
  const [main, second] = [a.chart('main'), a.chart('second')];
  main.set({ person: { chartSettings: { grid: false } } });
  main.set({ person: { chartSettings: { grid: false } }, layout: { levels: { width: 1 } } });
  expect([main.own.shown, second.own.shown]).toEqual([0, 1]);
  b.store.create('Another');
  expect([main.own.shown, second.own.shown]).toEqual([0, 1]);
});

test('another tab: a first setting and the way back to the default arrive as well', () => {
  const browser = browserHere();
  const a = pageOf(browser.tab());
  const inA = a.chart('main');
  a.store.create('Both');
  const b = pageOf(browser.tab());
  const inB = b.chart('main');
  inA.set({ ...volume(0.4), person: { chartSettings: { grid: false } } });
  expect(inB.own.saved).toEqual({ ...volume(0.4), person: { chartSettings: { grid: false } } });
  inA.set({ layout: { volume: undefined }, person: { chartSettings: undefined } } as any);
  expect([heightOf(inB), inB.own.saved.person ?? {}]).toEqual([undefined, {}]);
});

test('texts in the browser that are no layouts do no harm, also a setting of a person from a newer version', async () => {
  const browser = browserHere();
  for (const [name, text] of [
    ['row/number', '5'],
    ['row/text', '"a"'],
    ['row/null', 'null'],
    ['row/list', '[]'],
    ['row/no-time', '{"value":{"version":1,"name":"No time","charts":{}}}'],
    ['row/nanoseconds', row(layout('Nanoseconds'), 1.79e18)],
    ['earlier/next', JSON.stringify([1.79e18, 1].map((at) => ({ at, value: layout('Before') })))],
  ] as const) {
    browser.all.set(name, text);
  }
  browser.all.set('row/person', row({ version: 2, settings: {} }));
  browser.all.set('row/next', row({ version: 2, name: 5 }));
  const { store, chart, names } = pageOf(browser.tab());
  expect(store.state.layouts).toEqual([{ id: 'next', name: null, always: null, isNewer: true }]);
  expect((await store.earlier('next')).map(({ at }) => at)).toEqual([1]);
  chart('main').set(volume(0.4));
  expect(names()).toEqual([null, null]);
});

test('a browser that gives nothing at all: the page works, and says that everything is lost with it', () => {
  const broken = () => {
    throw new DOMException('denied', 'SecurityError');
  };
  const texts = { read: broken, write: broken };
  const { store, chart, names } = pageOf({ all: { ...texts, names: broken, watch: () => () => {} }, tab: texts });
  const main = chart('main');
  main.set(volume(0.4));
  store.create('Second');
  expect([names(), heightOf(main), store.state.onlyOnThisPage]).toEqual([[null, 'Second'], 0.4, true]);
});

test('with a server a full browser is only a danger until the server has it', async () => {
  const browser = browserHere();
  browser.on.isFull = true;
  const page = device(layoutServer(), browser);
  await settled();
  page.chart('main').set(volume(0.4));
  expect(page.store.state).toMatchObject({ onlyOnThisPage: true, onlyHere: false, saving: 'saving' });
  await page.after(1000);
  expect(page.store.state).toMatchObject({ onlyOnThisPage: false, onlyHere: false, saving: 'saved' });
});

test('without a server the state is that of this browser', () => {
  const { store } = two();
  expect(store.state).toMatchObject({
    saving: 'saved',
    loading: 'loaded',
    problem: null,
    onlyHere: true,
    onlyOnThisPage: false,
  });
});

test('a page without a server that is hidden, seen again and ended', async () => {
  let seen = (_: boolean) => {};
  let watching = 0;
  const watch = (hears?: typeof seen) => {
    if (hears) {
      seen = hears;
    }
    watching++;
    return () => void watching--;
  };
  const browser = browserHere();
  const tab = browser.tab();
  const { store, chart } = pageOf({
    ...tab,
    all: { ...tab.all, watch: () => watch() },
    page: { watch, whenFree: (run) => run() },
  });
  chart('main').set(volume(0.4));
  seen(false);
  seen(true);
  expect(await store.flush()).toBe(0);
  store.destroy();
  expect(watching).toBe(0);
  expect(heightOf(pageOf(browser.tab()).chart('main'))).toBe(0.4);
});

test('a layout that arrives while something is in use opens when it is free, and listeners hear of it', async () => {
  const server = layoutServer();
  server.rows.set('a', {
    id: 'a',
    rev: 1,
    at: 1,
    value: layout('A', {
      charts: { main: { opens: { symbol: 'ACME', interval: '1h' }, settings: volume(0.4).layout } },
    }),
  });
  const [browser, waiting] = [browserHere(), [] as (() => void)[]];
  const { store, chart } = pageOf(
    { ...browser.tab(), page: { watch: () => () => {}, whenFree: (run) => void waiting.push(run) } },
    { now: 1 },
    server.storage,
  );
  const main = chart('main');
  await settled();
  let open: string | null = null;
  store.watch(() => (open = store.state.open));
  expect([open, heightOf(main)]).toEqual([null, undefined]);
  waiting.at(-1)!();
  expect([open, heightOf(main)]).toEqual(['a', 0.4]);
  // The next page of this tab begins with it.
  expect(pageOf(browser.tab()).store.state.open).toBe('a');
});
