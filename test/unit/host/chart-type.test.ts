import { afterEach, beforeEach, expect, test, vi } from 'vitest';
import { layersOf } from '../../../src/chart/panes.ts';
import { legendRows } from '../../../src/legend-rows.ts';
import type { ChartType, Layer } from '../../../src/module-types.ts';
import { blocks } from '../../helpers/blocks.ts';
import { FakeChart, fakeModule, labels, row } from '../../helpers/fake-module.ts';

const log = vi.spyOn(console, 'error');
beforeEach(() => void log.mockReset().mockImplementation(() => {}));
afterEach(() => expect(log).not.toHaveBeenCalled());

const typeOf = (id: string, layer: Layer = { draw() {} }): ChartType => ({ id, name: id, layer });

test('the last module in the list counts, and the one before when it leaves', () => {
  const chart = new FakeChart();
  const { host } = chart;
  const [a, b] = [blocks({ id: 'a' }), blocks({ id: 'b' })];
  expect(host.type).toBeNull();
  host.set([a, b]);
  expect(host.type).toMatchObject({ id: 'b', name: 'Blocks', derived: false });
  a.seen.chart!.setType(typeOf('late'));
  expect(host.type!.id).toBe('b');
  const { changes } = chart;
  host.set([a]);
  expect(host.type!.id).toBe('late');
  a.seen.chart!.setType(null);
  expect(host.type).toBeNull();
  // The chart hears of both.
  expect(chart.changes).toBe(changes + 2);
});

test('null of the last module is no wish, and not the candles', () => {
  const { host } = new FakeChart();
  const [a, b] = [blocks({ id: 'a' }), blocks({ id: 'b' })];
  host.set([a, b]);
  b.seen.chart!.setType(null);
  expect(host.type!.id).toBe('a');
});

test('the same panes until the type changes', () => {
  const { host } = new FakeChart();
  const [types, other] = [blocks(), fakeModule('other', ({ main }) => void main.addLayer(row('other')))];
  host.set([other]);
  const without = host.panes;
  expect(without[0]).not.toHaveProperty('type');
  host.set([other, types]);
  const { panes } = host;
  expect(panes).not.toBe(without);
  expect(host.panes).toBe(panes);
  expect(panes[0]!.type).toBe(host.type);
  // It is no layer for what looks at `layers`, such as what is under a pointer.
  expect(labels(host)).toEqual([['other']]);
  types.seen.chart!.setType(typeOf('dots'));
  expect(host.panes).not.toBe(panes);
  expect(host.panes[0]!.type!.id).toBe('dots');
});

for (const [what, type] of Object.entries({
  'no id': { id: '', name: 'Dots', layer: { draw() {} } },
  'no name': { id: 'dots', name: undefined, layer: { draw() {} } },
  'no layer': { id: 'dots', name: 'Dots' },
  'no draw': { id: 'dots', name: 'Dots', layer: {} },
  'nothing in it': {},
  nothing: undefined,
})) {
  test(`${what}: module-failed, and the others stay`, () => {
    const chart = new FakeChart();
    const good = blocks();
    const bad = fakeModule('bad', ({ setType }) => setType(type as unknown as ChartType));
    chart.host.set([good, bad]);
    expect(chart.host.type!.id).toBe('blocks');
    expect(chart.host.failed).toEqual(['bad']);
    expect(chart.errors).toMatchObject([{ code: 'module-failed', cause: expect.any(TypeError) }]);
  });
}

for (const name of ['update', 'range', 'draw', 'legend', 'history'] as const) {
  test(`a throw in ${name}: module-failed, once, and there is no type`, () => {
    const chart = new FakeChart();
    const boom = new Error('boom');
    const fail = () => {
      throw boom;
    };
    const layer =
      name === 'history' ? Object.defineProperty({}, name, { get: fail, enumerable: true }) : { [name]: fail };
    const other = fakeModule('other', ({ main }) => void main.addLayer(row('other')));
    chart.host.set([other, blocks({ layer })]);
    chart.frame();
    chart.frame();
    expect(chart.errors).toMatchObject([{ code: 'module-failed', module: 'types', cause: boom }]);
    expect(chart.host.failed).toEqual(['types']);
    expect(chart.host.type).toBeNull();
    expect(labels(chart.host)).toEqual([['other']]);
  });
}

test('a type that was replaced, or whose module has left, is not called', () => {
  const { host } = new FakeChart();
  const calls: string[] = [];
  const recorded = (id: string): ChartType =>
    typeOf(id, {
      get history() {
        calls.push(`${id} history`);
        return 1;
      },
      update: () => void calls.push(`${id} update`),
      range: () => (calls.push(`${id} range`), null),
      draw: () => void calls.push(`${id} draw`),
      legend: legendRows(() => (calls.push(`${id} legend`), null)),
    });
  /** What a frame that still has this layer calls. */
  const call = (layer: Layer) => {
    calls.length = 0;
    layer.update!({ bars: [], symbol: {} as never, complete: true, interval: '1D', waited: 0 });
    layer.range!(0, 1);
    layer.draw({} as never, {} as never);
    layer.legend?.(0);
    void layer.history;
    return calls;
  };
  const types = fakeModule('types', ({ setType }) => setType(recorded('a')));
  host.set([types]);
  const [a] = layersOf(host.panes[0]!);
  expect(call(a!)).toEqual(['a update', 'a range', 'a draw', 'a legend', 'a history']);
  types.charts[0]!.setType(recorded('b'));
  const [b] = layersOf(host.panes[0]!);
  expect(call(a!)).toEqual([]);
  expect(call(b!)).toHaveLength(5);
  host.set([]);
  expect(call(b!)).toEqual([]);
});

test('after the module has left setType does nothing', () => {
  const chart = new FakeChart();
  const types = blocks();
  chart.host.set([types]);
  chart.host.set([]);
  const { changes } = chart;
  types.seen.chart!.setType(typeOf('late'));
  types.seen.chart!.setType(undefined as never);
  expect(chart.host.type).toBeNull();
  expect(chart.host.panes).toEqual([{ layers: [] }]);
  expect([chart.changes, chart.errors]).toEqual([changes, []]);
});

test('what the module does with its object later changes nothing', () => {
  const { host } = new FakeChart();
  const type = { ...typeOf('dots'), derived: true };
  host.set([fakeModule('types', ({ setType }) => setType(type))]);
  Object.assign(type, { id: 'other', name: 'Other', derived: false, layer: null });
  expect(host.type).toMatchObject({ id: 'dots', name: 'dots', derived: true, layer: { draw: expect.any(Function) } });
});

test('id and name are texts, whatever a module without types passes', () => {
  const { host } = new FakeChart();
  host.set([
    fakeModule('types', ({ setType }) => setType({ id: 5, name: 6, derived: 'yes', layer: { draw() {} } } as never)),
  ]);
  expect(host.type).toMatchObject({ id: '5', name: '6', derived: true });
});
