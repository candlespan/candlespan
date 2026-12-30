// The symbols of the list on a chart: what is loaded, where it stands, and in which order.
import { expect, test, vi } from 'vitest';
import { showSymbols } from '../../../src/compare/attach.ts';
import { withOptions, type CompareLiveOptions } from '../../../src/compare/options.ts';
import { layersOf } from '../../../src/chart/panes.ts';
import type { ModuleChart, OtherSymbol } from '../../../src/module-types.ts';
import { FakeDatafeed } from '../../helpers/fake-datafeed.ts';
import { FakeChart, fakeModule } from '../../helpers/fake-module.ts';
import { readColor } from '../../helpers/read-color.ts';
import { symbolList } from '../../helpers/symbol-list.ts';

vi.mock('../../../src/render/css-color.ts', () => ({ cssColors: () => readColor }));

function setup(options: CompareLiveOptions = {}, initial: readonly unknown[] = []) {
  const chart = new FakeChart();
  const own = symbolList(options, initial);
  let settings = withOptions({}, options);
  let module!: ModuleChart;
  chart.host.set([fakeModule('compare', (given) => void (module = given))]);
  const loadSymbol = vi.spyOn(module, 'loadSymbol');
  const shown = showSymbols(module, own.list, {
    settings: () => settings,
    hasMenu: () => true,
    remove: () => {},
    set: () => {},
    hide: (item, hidden) => own.list.change(item, { hidden }),
  });
  own.list.watch(() => shown.follow());
  shown.follow();
  return {
    ...own,
    chart,
    loadSymbol,
    names: () => own.list.items.map(shown.nameOf),
    update(changes: CompareLiveOptions) {
      settings = withOptions(settings, changes);
      own.update(changes);
      shown.follow();
    },
    /** The symbols in each pane, in the order in which they are drawn. */
    panes: () =>
      chart.host.panes.map((pane) =>
        layersOf(pane).map(
          ({ other }) =>
            own.list.items[chart.loaded.findIndex(({ symbol }) => symbol === other?.symbol)]?.symbol ?? '?',
        ),
      ),
  };
}

test('add, another pane and back: it is loaded once, and never removed', () => {
  const { list, chart, panes } = setup();
  const added = list.add('SPX');
  expect(panes()).toEqual([['SPX']]);
  list.change(added, { pane: 'own' });
  expect(panes()).toEqual([[], ['SPX']]);
  // Its pane writes prices as this symbol has them, not as the one of the chart.
  expect(chart.host.panes[1]!.format!(1234.56789)).toBe(chart.loaded[0]!.symbol.format(1234.56789));
  list.change(added, { pane: 'main' });
  expect(panes()).toEqual([['SPX']]);
  expect(chart.log).toEqual(['load SPX']);
});

test('the order on the chart is that of the list, also after one was in another pane', () => {
  const { list, panes } = setup({}, [{ symbol: 'A' }, { symbol: 'B' }, { symbol: 'C' }]);
  list.change(list.items[0]!, { pane: 'own' });
  expect(panes()).toEqual([['B', 'C'], ['A']]);
  list.change(list.items[0]!, { pane: 'main' });
  expect(panes()).toEqual([['A', 'B', 'C']]);
});

test('one that is removed leaves the chart, and its subscription ends', () => {
  const { list, chart } = setup({}, [{ symbol: 'A', pane: 'own' }, { symbol: 'B' }]);
  list.remove(list.items[0]!);
  expect(chart.host.panes.map((pane) => layersOf(pane).length)).toEqual([1]);
  expect(chart.log).toEqual(['load A', 'load B', 'remove A']);
});

test('one with a name gets that datafeed, one without follows the chart', () => {
  const feed = new FakeDatafeed();
  const named = setup({ datafeeds: { indexes: feed } }, [{ symbol: 'SPX', datafeed: 'indexes' }]);
  expect(named.loadSymbol.mock.calls.map(([, symbol, datafeed]) => [symbol, datafeed])).toEqual([['SPX', feed]]);
  const plain = setup({}, [{ symbol: 'SPX' }]);
  expect(plain.loadSymbol.mock.calls.map(([, symbol, datafeed]) => [symbol, datafeed])).toEqual([['SPX', undefined]]);
});

test('another object under a name loads its symbols again, the same one does not', () => {
  const [stocks, indexes] = [new FakeDatafeed(), new FakeDatafeed()];
  const { chart, update } = setup({ datafeeds: { stocks, indexes } }, [
    { symbol: 'A', datafeed: 'stocks' },
    { symbol: 'SPX', datafeed: 'indexes' },
  ]);
  const reloads = chart.loaded.map(({ symbol }) => (symbol.reload = vi.fn()));
  const fresh = new FakeDatafeed();
  update({ datafeeds: { stocks, indexes: fresh } });
  update({ datafeeds: { stocks, indexes: fresh } });
  update({ datafeeds: { stocks } });
  expect(reloads.map(({ mock }) => mock.calls)).toEqual([[], [[fresh]]]);
  expect(chart.log).toEqual(['load A', 'load SPX']);
});

test('the same name from two datafeeds: both say which', () => {
  const [stocks, indexes] = [new FakeDatafeed(), new FakeDatafeed()];
  const { list, names } = setup({ datafeeds: { stocks, indexes } }, [
    { symbol: 'ABC', datafeed: 'stocks' },
    { symbol: 'ABC', datafeed: 'indexes' },
  ]);
  expect(names()).toEqual(['ABC (stocks)', 'ABC (indexes)']);
  list.remove(list.items[1]!);
  expect(names()).toEqual(['ABC']);
});

test('one that this page cannot load: nothing is asked, and its row says so and can be removed', () => {
  const { chart } = setup({}, [{ symbol: 'SPX', datafeed: 'gone' }]);
  const row = layersOf(chart.host.panes[0]!)[0]!.legend!(0)!;
  expect(row).toMatchObject({ always: true, label: 'SPX', note: { text: 'Not available here', kind: 'error' } });
  expect(row.actions!.map(({ label }) => label)).toEqual(['Remove SPX']);
  expect(chart.log).toEqual([]);
});

test('a hidden one stays loaded and in its place, and does not count for the scale', () => {
  const { list, chart, panes } = setup({}, [{ symbol: 'A' }, { symbol: 'B' }]);
  const rowOf = () => layersOf(chart.host.panes[0]!)[0]!.legend!(0)!;
  list.change(list.items[0]!, { hidden: true });
  // A layer without `other` draws no line, and prices stay prices.
  expect(panes()).toEqual([['?', 'B']]);
  expect(rowOf()).toMatchObject({ label: 'A', values: [], note: { text: 'hidden', kind: 'quiet' } });
  rowOf()
    .actions!.find(({ icon }) => icon === 'show')!
    .run(null!);
  expect(panes()).toEqual([['A', 'B']]);
  expect(chart.log).toEqual(['load A', 'load B']);
});

test('the buttons of a row: one that failed is tried again, and without a legend there is no row', () => {
  const { chart, update, list } = setup({}, [{ symbol: 'A' }, { symbol: 'B', hidden: true }]);
  chart.state.set({
    ...chart.state.current,
    theme: { ...chart.state.current.theme, background: '#ffffff', text: '#000000' },
  });
  const [line, hidden] = layersOf(chart.host.panes[0]!);
  const icons = () => line!.legend!(0)!.actions!.map(({ icon }) => icon);
  const symbol = chart.loaded[0]!.symbol as { -readonly [Key in keyof OtherSymbol]: OtherSymbol[Key] };
  symbol.status = 'loading';
  expect(icons()).toEqual(['settings', 'hide', 'remove']);
  symbol.status = 'failed';
  symbol.reload = vi.fn();
  expect(icons()).toEqual(['again', 'hide', 'remove']);
  line!.legend!(0)!.actions![0]!.run(null!);
  expect(symbol.reload).toHaveBeenCalledOnce();
  symbol.info = { ...chart.state.current.info!, name: 'Acme Inc.' };
  expect([line!.legend!(0)!.actions![1]!.label, list.items.length]).toEqual(['Hide Acme Inc.', 2]);
  update({ legend: false });
  expect([line!.legend!(0), hidden!.legend!(0)]).toEqual([null, null]);
});

test('a color that is lost on the background is made clear, and anew with another theme', () => {
  const { chart } = setup({}, [{ symbol: 'A', color: '#111111' }]);
  const color = () => layersOf(chart.host.panes[0]!)[0]!.other!.color;
  const on = (background: string) =>
    chart.state.set({ ...chart.state.current, theme: { ...chart.state.current.theme, background, text: '#eeeeee' } });
  on('#000000');
  expect(color()).not.toBe('#111111');
  on('#ffffff');
  expect(color()).toBe('#111111');
});
