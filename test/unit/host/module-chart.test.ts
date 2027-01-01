// What a module can do with its elements, the focus, the buttons in its legend row, its notice and the scope of a symbol.
import { expect, test, vi } from 'vitest';
import { ModuleFailure } from '../../../src/host/attached-module.ts';
import type { ModuleHost } from '../../../src/host/module-host.ts';
import type { Frame, LegendRow, Pane } from '../../../src/module-types.ts';
import { element, elementNames, FakeChart, fakeModule, row } from '../../helpers/fake-module.ts';

test('addElement returns what takes the element back, once and only this one', () => {
  const chart = new FakeChart();
  const [a, b] = [fakeModule('a'), fakeModule('b')];
  chart.host.set([a, b]);
  const [own, other] = [a.charts[0]!, b.charts[0]!];
  const [x, y] = [element('x'), element('y')];
  const removeFirst = own.addElement('top', x);
  own.addElement('top', y);
  const removeAgain = own.addElement('top', x);
  other.addElement('top', x);
  expect(elementNames(chart.host)).toEqual(['x', 'y', 'x', 'x']);
  removeFirst();
  expect(elementNames(chart.host)).toEqual(['y', 'x', 'x']);
  const before = chart.changes;
  removeFirst();
  expect(elementNames(chart.host)).toEqual(['y', 'x', 'x']);
  expect(chart.changes).toBe(before);
  removeAgain();
  expect(elementNames(chart.host)).toEqual(['y', 'x']);
  expect(chart.changes).toBe(before + 1);
});

test('addElement: "top", "end" and "side" are lists of their own, another place is a TypeError', () => {
  const chart = new FakeChart();
  const [a, b] = [fakeModule('a'), fakeModule('b')];
  chart.host.set([a, b]);
  const [own, other] = [a.charts[0]!, b.charts[0]!];
  const lists = () => (['top', 'end', 'side'] as const).map((place) => elementNames(chart.host, place));
  const [x, y] = [element('x'), element('y')];
  own.addElement('top', x);
  const remove = own.addElement('side', x);
  other.addElement('side', y);
  other.addElement('end', y);
  expect(lists()).toEqual([['x'], ['y'], ['x', 'y']]);
  const before = chart.changes;
  for (const wrong of ['middle', undefined]) {
    expect(() => own.addElement(wrong as never, y)).toThrow(new TypeError('addElement needs a place and an element'));
  }
  expect(chart.changes).toBe(before);
  remove();
  expect(lists()).toEqual([['x'], ['y'], ['y']]);
  chart.host.set([a]);
  expect(lists()).toEqual([['x'], [], []]);
});

test('the removal of an element does nothing any more once the module has left', () => {
  const chart = new FakeChart();
  const a = fakeModule('a');
  chart.host.set([a]);
  const own = a.charts[0]!;
  const remove = own.addElement('top', element('x'));
  chart.host.set([]);
  const before = chart.changes;
  remove();
  own.addElement('top', element('late'))();
  expect(chart.changes).toBe(before);
  expect(elementNames(chart.host)).toEqual([]);
});

test('focus() gives the chart the focus, also out of a cleanup, but not after it', () => {
  const chart = new FakeChart();
  const a = fakeModule(
    'a',
    ({ focus }) =>
      () =>
        focus(),
  );
  chart.host.set([a]);
  a.charts[0]!.focus();
  expect(chart.focused).toBe(1);
  chart.host.set([]);
  expect(chart.focused).toBe(2);
  a.charts[0]!.focus();
  expect(chart.focused).toBe(2);
});

test('a row keeps its key and `always`, and run gets the button that was pressed', () => {
  const run = vi.fn<(button: HTMLElement) => void>();
  const legend = (): LegendRow => ({
    key: 7 as never,
    always: true,
    label: 'SMA 20',
    values: [],
    actions: [{ icon: 'settings', label: 'Settings', run }],
  });
  const chart = new FakeChart();
  chart.host.set([
    fakeModule('a', ({ main }) => void main.addLayer(row('a', { legend }))),
    fakeModule('b', ({ main }) => void main.addLayer(row('b'))),
  ]);
  const [own, other] = chart.host.panes[0]!.layers.map((layer) => layer.legend!(0)!);
  // As a text: a number would never be the same as the text of the next frame.
  expect(own!.key).toBe('7');
  expect(other!.key).toBeUndefined();
  expect([own!.always, other!.always]).toEqual([true, undefined]);
  const button = element('button');
  own!.actions![0]!.run(button);
  expect(run.mock.calls).toEqual([[button]]);
});

test('notice: set, equal, changed, null, empty', () => {
  const chart = new FakeChart();
  const a = fakeModule('a');
  chart.host.set([a]);
  const { notice } = a.charts[0]!;
  /** What stands there after the call, and how often the chart heard of it. */
  const after = (text: string | null) => {
    const before = chart.changes;
    notice(text);
    return [chart.host.notices, chart.changes - before];
  };
  expect(after('Orders: not live')).toEqual([['Orders: not live'], 1]);
  expect(after('Orders: not live')).toEqual([['Orders: not live'], 0]);
  expect(after('Orders: 3, not shown')).toEqual([['Orders: 3, not shown'], 1]);
  expect(after(null)).toEqual([[], 1]);
  expect(after('')).toEqual([[], 0]);
  notice('again');
  expect(after('')).toEqual([[], 1]);
  // As a text: anything else would fail in the code of the chart.
  expect(after(5 as never)).toEqual([['5'], 1]);
});

test('a notice goes with its module, and one that has left can set none', () => {
  const chart = new FakeChart();
  const [a, b] = ['a', 'b'].map((name) => fakeModule(name, ({ notice }) => (notice(name), () => notice('late'))));
  chart.host.set([a!, b!]);
  expect(chart.host.notices).toEqual(['a', 'b']);
  chart.host.set([b!, a!]);
  expect(chart.host.notices).toEqual(['b', 'a']);
  chart.host.set([b!]);
  const before = chart.changes;
  a!.charts[0]!.notice('later');
  expect(chart.host.notices).toEqual(['b']);
  expect(chart.changes).toBe(before);
});

test('scope: the same for two modules, aborted for one that has left', () => {
  const chart = new FakeChart();
  const [a, b] = [fakeModule('a'), fakeModule('b')];
  chart.host.set([a, b]);
  const { scope } = a.charts[0]!;
  const owner = scope();
  expect(owner).toBe(chart.scope());
  expect(b.charts[0]!.scope()).toBe(owner);
  expect(owner.signal.aborted).toBe(false);
  chart.host.set([b]);
  expect(scope().signal.aborted).toBe(true);
  // The one that both had goes on: it belongs to the symbol.
  expect(owner.signal.aborted).toBe(false);
  expect(b.charts[0]!.scope()).toBe(owner);
});

/** The names of the elements in each pane. */
const placed = ({ panes }: ModuleHost) =>
  panes.map(({ elements = [] }) => elements.map((each) => (each.element as unknown as { name: string }).name));
const nowhere = () => null;

test('elements of the main pane are joined in the order of the modules, those of a pane stay with it', () => {
  const chart = new FakeChart();
  const panes: Pane[] = [];
  const adding = (name: string) =>
    fakeModule(name, ({ main, addPane }) => {
      const own = addPane();
      panes.push(own);
      own.addLayer(row(name));
      own.addElement(element(`${name} in its pane`), nowhere);
      main.addElement(element(name), nowhere);
      main.addElement(element(`${name} again`), nowhere);
    });
  chart.host.set([adding('a'), adding('b')]);
  expect(placed(chart.host)).toEqual([['a', 'a again', 'b', 'b again'], ['a in its pane'], ['b in its pane']]);
  // By its key the chart knows a pane that was changed while it was drawn.
  const keys = () => chart.host.panes.map(({ key }) => key);
  const before = keys();
  panes[0]!.addElement(element('late'), nowhere);
  panes[0]!.addLayer(row('late'));
  expect(placed(chart.host)[1]).toEqual(['a in its pane', 'late']);
  expect(keys()[1]).toBe(before[1]);
  expect(before[1]).not.toBe(before[2]);
});

test('an element that is taken back is gone once, and only this one', () => {
  const chart = new FakeChart();
  const a = fakeModule('a');
  chart.host.set([a]);
  const { main, addPane } = a.charts[0]!;
  const x = element('x');
  const remove = main.addElement(x, nowhere);
  main.addElement(x, nowhere);
  const before = chart.changes;
  remove();
  remove();
  expect(placed(chart.host)).toEqual([['x']]);
  expect(chart.changes).toBe(before + 1);

  const pane = addPane();
  const removeLater = pane.addElement(element('y'), nowhere);
  pane.remove();
  const removeLast = main.addElement(element('z'), nowhere);
  chart.host.set([]);
  const after = chart.changes;
  for (const each of [removeLater, removeLast, pane.addElement(x, nowhere), main.addElement(x, nowhere)]) {
    each();
  }
  expect(placed(chart.host)).toEqual([[]]);
  expect(chart.changes).toBe(after);
});

test('no element, and one around the chart: TypeError, and nothing is added', () => {
  const chart = new FakeChart();
  const a = fakeModule('a');
  chart.host.set([a]);
  const { main } = a.charts[0]!;
  for (const wrong of [null, undefined, 'div', { nodeType: 3 }]) {
    expect(() => main.addElement(wrong as never, nowhere)).toThrow(TypeError);
  }
  chart.checkElement = () => {
    throw new TypeError('around the chart');
  };
  expect(() => main.addElement(element('x'), nowhere)).toThrow('around the chart');
  expect(placed(chart.host)).toEqual([[]]);
});

test('a place that throws, also in what it returns, is a failure of the module', () => {
  const broken = () => {
    throw new Error('boom');
  };
  for (const place of [
    broken,
    () => ({
      x: 0,
      get y() {
        return broken();
      },
    }),
  ]) {
    const chart = new FakeChart();
    chart.host.set([fakeModule('a', ({ main }) => void main.addElement(element('x'), place)), fakeModule('b')]);
    const [added] = chart.host.panes[0]!.elements!;
    let failure: unknown;
    try {
      added!.place({} as Frame, null);
    } catch (error) {
      failure = error;
    }
    expect(failure).toBeInstanceOf(ModuleFailure);
    chart.host.fail(failure as ModuleFailure);
    expect(chart.errors.map(({ message }) => message)).toEqual(['Module "a" failed: boom']);
    // The frame may still have the element. It asks no more.
    expect(added!.place({} as Frame, null)).toBeNull();
  }
});

test('place gets the frame and the crosshair, and what it returns stays what it is', () => {
  const chart = new FakeChart();
  // As a number this would be 0, the top of the pane.
  const place = vi.fn(() => ({ x: 8, y: null as unknown as number, more: 'x' }));
  chart.host.set([fakeModule('a', ({ main }) => void main.addElement(element('x'), place))]);
  const [added] = chart.host.panes[0]!.elements!;
  const [frame, crosshair] = [{} as Frame, { y: 5, value: 100 }];
  expect(added!.place(frame, crosshair)).toEqual({ x: 8, y: null });
  expect(place.mock.calls).toEqual([[frame, crosshair]]);
});
