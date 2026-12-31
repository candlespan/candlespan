import { expect, test, vi } from 'vitest';
import { legendRows } from '../../../src/legend-rows.ts';
import type { LegendRow, ModuleChart, ModuleEntry, Pane } from '../../../src/module-types.ts';
import {
  element,
  elementNames,
  FakeChart,
  fakeModule,
  fullModule,
  labels,
  row,
  themeOf,
} from '../../helpers/fake-module.ts';

test('attaches in order, once', () => {
  const { host } = new FakeChart();
  const order: string[] = [];
  const a = fakeModule('a', () => void order.push('a'));
  const b = fakeModule('b', () => void order.push('b'));
  host.set([a, b]);
  host.set([a, b]);
  expect(order).toEqual(['a', 'b']);
});

test('without modules there is the main pane and nothing else', () => {
  const chart = new FakeChart();
  chart.host.set([]);
  expect(chart.host).toMatchObject({ panes: [{ layers: [] }], elements: { top: [], side: [] }, failed: [] });
  expect(chart.host.theme).toBeUndefined();
  expect(chart.host.language).toBeUndefined();
  expect(chart.changes).toBe(0);
});

test('a module that has not started yet is not shown as failed', () => {
  const { host } = new FakeChart();
  let failed: readonly string[] | undefined;
  host.set([fakeModule('a', () => void (failed = host.failed)), fakeModule('b')]);
  expect(failed).toEqual([]);
});

test('set removes what is missing, keeps what stays, also when the order changes', () => {
  const { host } = new FakeChart();
  const [a, b, c] = [fullModule('a'), fullModule('b'), fullModule('c')];
  host.set([a, b, c]);
  expect(labels(host)).toEqual([['a', 'b', 'c'], ['a'], ['b'], ['c']]);
  host.set([c, a]);
  expect(labels(host)).toEqual([['c', 'a'], ['c'], ['a']]);
  expect(elementNames(host)).toEqual(['c', 'a']);
  expect([a, b, c].map((each) => each.cleanup.mock.calls.length)).toEqual([0, 1, 0]);
  expect([a, b, c].map((each) => each.charts.length)).toEqual([1, 1, 1]);
});

test('all changes of one call reach the chart together, and an equal list is no change', () => {
  const chart = new FakeChart();
  const [a, b] = [fullModule('a'), fullModule('b')];
  chart.host.set([a]);
  expect(chart.changes).toBe(1);
  chart.host.set([b]);
  expect(chart.changes).toBe(2);
  chart.host.set([b]);
  expect(chart.changes).toBe(2);
  chart.host.set([a, b]);
  chart.host.set([b, a]);
  expect(chart.changes).toBe(4);
  chart.host.set([]);
  expect(chart.changes).toBe(5);
});

test.each<[string, (api: ModuleChart) => void]>([
  ['a layer', ({ main }) => main.addLayer(row('late'))],
  ['a pane', ({ addPane }) => addPane()],
  ['an element', ({ addElement }) => addElement('top', element('late'))],
  ['a theme', ({ setTheme }) => setTheme(themeOf('late'))],
  ['a language', ({ setLanguage }) => setLanguage({ locale: 'pl' })],
])('%s that a module adds later reaches the chart, an error is no change', (_what, act) => {
  const chart = new FakeChart();
  const a = fakeModule('a');
  chart.host.set([a]);
  expect(chart.changes).toBe(1);
  act(a.charts[0]!);
  expect(chart.changes).toBe(2);
  a.charts[0]!.reportError(new Error('offline'));
  expect(chart.changes).toBe(2);
});

test('an element that the chart refuses fails its module', () => {
  const chart = new FakeChart();
  chart.checkElement = () => {
    throw new RangeError('the chart is in it');
  };
  chart.host.set([fakeModule('a', ({ addElement }) => addElement('top', element('a')))]);
  expect(chart.host).toMatchObject({ failed: ['a'], elements: { top: [], side: [] } });
});

test('a list that the page changes afterwards counts only when it is set again', () => {
  const { host } = new FakeChart();
  const [a, b] = [fullModule('a'), fullModule('b')];
  const list = [a];
  host.set(list);
  list.push(b);
  expect(labels(host)).toEqual([['a'], ['a']]);
  host.set(list);
  expect(labels(host)).toEqual([['a', 'b'], ['a'], ['b']]);
});

test('attach may return nothing, or something that is no function', () => {
  const chart = new FakeChart();
  chart.host.set([
    { name: 'plain', attach() {} },
    { name: 'number', attach: (() => 5) as unknown as () => void },
  ]);
  chart.host.set([]);
  expect(chart.errors).toEqual([]);
});

test('everything a module added is gone after it left, and its cleanup ran once', () => {
  const chart = new FakeChart();
  const a = fullModule('a');
  chart.host.set([a]);
  const heard = vi.fn();
  a.charts[0]!.watch(heard);
  a.charts[0]!.setTheme(themeOf('a'));
  a.charts[0]!.setLanguage({ locale: 'pl' });
  chart.host.set([]);
  heard.mockClear();
  expect(chart.watchers).toBe(0);
  chart.update({ symbol: 'MSFT' });
  expect(heard).not.toHaveBeenCalled();
  expect(chart.host).toMatchObject({
    panes: [{ layers: [] }],
    elements: { top: [], side: [] },
    theme: undefined,
    language: undefined,
  });
  chart.host.destroy();
  expect(a.cleanup).toHaveBeenCalledTimes(1);
});

test('one module object on two hosts works independently', () => {
  const [one, two] = [new FakeChart(), new FakeChart()];
  const a = fullModule('a');
  one.host.set([a]);
  two.host.set([a]);
  one.host.set([]);
  expect(labels(one.host)).toEqual([[]]);
  expect(labels(two.host)).toEqual([['a'], ['a']]);
  expect(a.cleanup).toHaveBeenCalledTimes(1);
});

test('the same object twice in one list throws RangeError and changes nothing', () => {
  const chart = new FakeChart();
  const [a, b] = [fullModule('a'), fullModule('b')];
  chart.host.set([a]);
  expect(() => chart.host.set([b, b])).toThrow(RangeError);
  expect(labels(chart.host)).toEqual([['a'], ['a']]);
  expect(b.charts).toEqual([]);
  expect(chart.changes).toBe(1);
});

test('an entry that is no module throws TypeError and changes nothing', () => {
  const { host } = new FakeChart();
  const a = fullModule('a');
  for (const wrong of [undefined, null, false, 'volume', {}, { name: 'a' }, { attach() {} }]) {
    expect(() => host.set([a, wrong as unknown as ModuleEntry])).toThrow(TypeError);
  }
  expect(a.charts).toEqual([]);
});

test('the panes: a change gives a new array, the old one stays as it was, and without a change it is the same one', () => {
  const chart = new FakeChart();
  const a = fakeModule('a');
  chart.host.set([a]);
  const api = a.charts[0]!;
  let pane!: Pane;
  let removeLayer!: () => void;
  const steps = [
    () => void (removeLayer = api.main.addLayer(row('first'))),
    () => void api.main.addLayer(row('second')),
    () => void (pane = api.addPane({ format: String })),
    () => void pane.addLayer(row('third')),
    () => removeLayer(),
    () => pane.remove(),
  ];
  for (const step of steps) {
    const before = chart.host.panes;
    expect(chart.host.panes).toBe(before);
    const copy = before.map((each) => ({ ...each, layers: [...each.layers] }));
    step();
    expect(chart.host.panes).not.toBe(before);
    expect(before).toEqual(copy);
  }
  const after = chart.host.panes;
  api.setTheme(themeOf('a'));
  api.addElement('top', element('a'));
  expect(chart.host.panes).toBe(after);
});

test('a layer stays the same object while others come and go', () => {
  const { host } = new FakeChart();
  const [a, b] = [fullModule('a'), fullModule('b')];
  host.set([a]);
  const before = host.panes.map((pane) => pane.layers[0]);
  host.set([b, a]);
  expect([host.panes[0]!.layers[1], host.panes[2]!.layers[0]]).toEqual(before);
  expect(host.panes[0]!.layers[1]).toBe(before[0]);
});

test('a layer keeps its own `this`, its order and its history, also when they change', () => {
  const { host } = new FakeChart();
  class Average {
    length = 20;
    order = 'below' as const;
    get history() {
      return this.length * 5;
    }
    range(from: number, to: number) {
      return { min: from, max: to + this.length };
    }
    draw() {}
  }
  const layer = new Average();
  host.set([fakeModule('a', ({ main }) => void main.addLayer(layer))]);
  const [shown] = host.panes[0]!.layers;
  layer.length = 50;
  expect(shown).toMatchObject({ order: 'below', history: 250 });
  expect(shown!.range!(1, 2)).toEqual({ min: 1, max: 52 });
  expect(shown!.legend).toBeUndefined();
});

test('a note and late are read inside of the guard, and an empty note is none', () => {
  const chart = new FakeChart();
  const rowOf = (row: object) => {
    chart.host.set([
      fakeModule('a', ({ main }) => void main.addLayer({ draw() {}, legend: legendRows(() => row as LegendRow) })),
    ]);
    return chart.host.panes[0]!.layers[0]!.legend!(0);
  };
  const plain = { label: 'a', values: [{ text: '1', color: 'red', late: 1 }] };
  expect(rowOf({ ...plain, note: { text: 5, kind: 'loud' } })).toMatchObject({
    note: { text: '5', kind: 'quiet' },
    values: [{ text: '1', color: 'red', late: true }],
  });
  for (const note of [undefined, null, {}, { text: '', kind: 'error' }]) {
    expect(rowOf({ ...plain, note })!.note).toBeUndefined();
  }
  const broken = {
    ...plain,
    get note(): never {
      throw new Error('boom');
    },
  };
  expect(() => rowOf(broken)).toThrow();
  expect(chart.host.failed).toEqual([]);
});

test('addLayer and pane.remove take back one thing, a second call does nothing', () => {
  const chart = new FakeChart();
  const a = fakeModule('a');
  chart.host.set([a]);
  const { main, addPane } = a.charts[0]!;
  const layer = row('same');
  const removeFirst = main.addLayer(layer);
  main.addLayer(layer);
  const [one, two] = [addPane(), addPane()];
  const removeInPane = one.addLayer(row('one'));
  two.addLayer(row('two'));
  expect(labels(chart.host)).toEqual([['same', 'same'], ['one'], ['two']]);

  removeFirst();
  one.remove();
  expect(labels(chart.host)).toEqual([['same'], ['two']]);
  const { changes } = chart;
  removeFirst();
  one.remove();
  removeInPane();
  one.addLayer(row('late'))();
  main.remove();
  expect(labels(chart.host)).toEqual([['same'], ['two']]);
  expect(chart.changes).toBe(changes);
});

test('a layer that is taken off and put on again is the same one for the chart, also in another pane', () => {
  const { host } = new FakeChart();
  const a = fakeModule('a');
  host.set([a]);
  const { main, addPane } = a.charts[0]!;
  const [layer, neighbor] = [row('same'), row('neighbor')];
  const end = main.addLayer(layer);
  const shown = host.panes[0]!.layers[0];
  end();
  main.addLayer(neighbor);
  const pane = addPane();
  const endInPane = pane.addLayer(layer);
  expect(host.panes[1]!.layers[0]).toBe(shown);
  // The end of the first call has nothing to end any more.
  end();
  expect(labels(host)).toEqual([['neighbor'], ['same']]);
  // With its pane it is off too.
  pane.remove();
  const endAgain = main.addLayer(layer);
  expect(host.panes[0]!.layers[1]).toBe(shown);
  end();
  endInPane();
  expect(labels(host)).toEqual([['neighbor', 'same']]);
  endAgain();
  expect(labels(host)).toEqual([['neighbor']]);
});

test('the same layer twice at once is two, and each is removed alone', () => {
  const { host } = new FakeChart();
  const a = fakeModule('a');
  host.set([a]);
  const { main, addPane } = a.charts[0]!;
  const layer = row('same');
  const [end, other] = [main.addLayer(layer), addPane()];
  other.addLayer(layer);
  expect(host.panes[0]!.layers[0]).not.toBe(host.panes[1]!.layers[0]);
  end();
  expect(labels(host)).toEqual([[], ['same']]);
});

test('using ModuleChart after the module was removed does nothing', () => {
  const chart = new FakeChart();
  const a = fakeModule('a');
  chart.host.set([a]);
  const api = a.charts[0]!;
  const pane = api.addPane();
  chart.host.set([]);
  const { changes } = chart;
  const heard = vi.fn();
  const log = vi.spyOn(console, 'error').mockImplementation(() => {});
  api.main.addLayer(row('late'))();
  pane.addLayer(row('late'));
  pane.remove();
  api.addPane({ range: { min: 1, max: 0 } }).addLayer(row('late'));
  api.addElement('top', element('late'));
  api.watch(heard);
  api.update({ symbol: 'MSFT' });
  api.redraw();
  api.setTheme(themeOf('late'));
  api.setTheme(themeOf('nope'));
  api.setLanguage({ locale: 'pl' });
  api.setLanguage({ locale: 'not_a_locale' });
  api.reportError(new Error('late'));
  expect(log).not.toHaveBeenCalled();
  log.mockRestore();
  expect(heard).not.toHaveBeenCalled();
  expect(chart).toMatchObject({ changes, redraws: 0, errors: [] });
  expect(chart.state.current.symbol).toBe('AAPL');
  expect(chart.host).toMatchObject({
    panes: [{ layers: [] }],
    elements: { top: [], side: [] },
    theme: undefined,
    language: undefined,
  });
});

test('watch: called now and after a change, not after the module left', () => {
  const chart = new FakeChart();
  const heard: string[] = [];
  const a = fakeModule('a', ({ watch }) => watch((state) => heard.push(state.symbol)));
  chart.host.set([a]);
  expect(heard).toEqual(['AAPL']);
  chart.update({ symbol: 'MSFT' });
  chart.host.set([]);
  chart.update({ symbol: 'TSLA' });
  expect(heard).toEqual(['AAPL', 'MSFT']);
});

test('redraw and update reach the chart', () => {
  const chart = new FakeChart();
  chart.host.set([
    fakeModule('a', ({ redraw, update }) => {
      redraw();
      update({ symbol: 'MSFT', interval: '1h' });
    }),
  ]);
  expect(chart.redraws).toBe(1);
  expect(chart.state.current).toMatchObject({ symbol: 'MSFT', interval: '1h' });
});

test('destroy detaches in reverse order', () => {
  const chart = new FakeChart();
  const order: string[] = [];
  const named = (name: string) => fakeModule(name, () => () => void order.push(name));
  const [a, b, c] = [named('a'), named('b'), named('c')];
  chart.host.set([a, b, c]);
  const { changes } = chart;
  chart.host.destroy();
  chart.host.destroy();
  chart.host.set([a]);
  expect(order).toEqual(['c', 'b', 'a']);
  expect(a.charts).toHaveLength(1);
  expect(chart.changes).toBe(changes);
});

test('format: the price on the main pane, its own function, or a value of the chart', () => {
  const chart = new FakeChart();
  const a = fakeModule('a');
  chart.host.set([a]);
  const { main, addPane } = a.charts[0]!;
  expect(main.format(1.5)).toBe('$1.5');
  expect(addPane({ format: (value) => `${value}%` }).format(30)).toBe('30%');
  expect(chart.host.panes[1]!.format!(30)).toBe('30%');
  expect(addPane().format(1.5)).toBe('~1.5');
  expect(chart.host.panes[2]!.format).toBeUndefined();
});

test('a fixed range is copied, and one that is no axis throws RangeError', () => {
  const { host } = new FakeChart();
  const a = fakeModule('a');
  host.set([a]);
  const { addPane } = a.charts[0]!;
  const range = { min: 0, max: 100 };
  addPane({ range });
  range.max = -1;
  expect(host.panes[1]!.range).toEqual({ min: 0, max: 100 });
  for (const [min, max] of [
    [1, 1],
    [2, 1],
    [NaN, 1],
    [0, Infinity],
    [0, 1e200],
  ] as const) {
    expect(() => addPane({ range: { min, max } })).toThrow(RangeError);
  }
  expect(() => addPane({ range: { min: NaN } })).toThrow('from NaN to its layers');
  expect(host.panes).toHaveLength(2);
});

test('a time right of the last bar has to be one, and a layer that is gone is not asked', () => {
  const { host } = new FakeChart();
  let time: unknown = 5;
  const layer = { draw() {}, future: () => time as number };
  host.set([
    fakeModule('a', ({ main }) => void main.addLayer(layer)),
    fakeModule('b', ({ main }) => void main.addLayer({ draw() {} })),
  ]);
  const [first, second] = host.panes[0]!.layers;
  expect([first!.future!(7), second!.future]).toEqual([5, undefined]);
  for (time of [undefined, NaN, Infinity, 9e15]) {
    expect(() => first!.future!(7)).toThrow();
  }
  host.set([]);
  expect(first!.future).toBeUndefined();
});
