import { expect, it, test, vi } from 'vitest';
import type { ModuleChart, OptionsOver } from '../../../src/module-types.ts';
import { FakeChart, fakeModule } from '../../helpers/fake-module.ts';

const GRID_AND_UP = { grid: false, up: '#00c8ff' };
const codes = ({ errors }: FakeChart) => errors.map(({ code, module }) => `${code} ${module}`);

function setup(...names: string[]) {
  const chart = new FakeChart();
  const modules = names.map((name) => fakeModule(name));
  chart.host.set(modules);
  return { chart, modules, charts: modules.map(({ charts }) => charts[0]!) };
}

test('the last module in the list counts with its whole object', () => {
  const { chart, modules, charts } = setup('a', 'b');
  expect(chart.host.over).toBe(null);
  charts[1]!.setOptions({ timezone: 'UTC' });
  charts[0]!.setOptions(GRID_AND_UP);
  expect(chart.host.over).toEqual({ timezone: 'UTC' });
  chart.host.set([modules[0]!]);
  expect(chart.host.over).toEqual(GRID_AND_UP);
  charts[1]!.setOptions({ grid: true }); // it has left
  expect(chart.host.over).toEqual(GRID_AND_UP);
  charts[0]!.setOptions(null);
  expect(chart.host.over).toBe(null);
});

test('an empty object counts too', () => {
  const { chart, charts } = setup('a', 'b');
  charts[0]!.setOptions(GRID_AND_UP);
  charts[1]!.setOptions({});
  expect(chart.host.over).toEqual({});
});

test('equal content changes nothing', () => {
  const { chart, charts } = setup('a');
  charts[0]!.setOptions({ grid: false });
  const { changes } = chart;
  charts[0]!.setOptions({ grid: false });
  expect(chart.changes).toBe(changes);
  charts[0]!.setOptions(null);
  charts[0]!.setOptions(null);
  expect(chart.changes).toBe(changes + 1);
});

test('a copy of what a chart knows', () => {
  const { chart, charts } = setup('a');
  const own = { grid: false, symbol: 'X' };
  charts[0]!.setOptions(own);
  own.grid = true;
  expect(chart.host.over).toEqual({ grid: false });
});

it.each([
  { grid: 5 },
  { prices: 'yes' },
  { modules: null },
  { up: 'nope' },
  { down: 'nope' },
  { timezone: 'Mars/Base' },
  undefined,
])('what no chart can have, %j: the module fails', (over) => {
  const { chart, charts } = setup('a');
  charts[0]!.setOptions({ grid: false });
  charts[0]!.setOptions(over as OptionsOver);
  expect(codes(chart)).toEqual(['module-failed a']);
  expect(chart.host.over).toBe(null);
});

test("'exchange' is a time zone, and an undefined color is none", () => {
  const { chart, charts } = setup('a');
  charts[0]!.setOptions({ timezone: 'exchange', up: undefined, down: undefined });
  expect(chart.host.over).toEqual({ timezone: 'exchange' });
  expect(chart.errors).toEqual([]);
});

test('watchOptions: now, after a change, not for equal content and not after the module has left', () => {
  const { chart, charts } = setup('a');
  const heard = vi.fn<Parameters<ModuleChart['watchOptions']>[0]>();
  charts[0]!.watchOptions(heard);
  const { current } = chart.page;
  expect(heard.mock.calls).toEqual([[current]]);
  chart.page.set({ ...current });
  expect(heard).toHaveBeenCalledTimes(1);
  chart.page.set({ ...current, grid: false });
  expect(heard).toHaveBeenLastCalledWith({ ...current, grid: false });
  chart.host.set([]);
  chart.page.set(current);
  expect(heard).toHaveBeenCalledTimes(2);
});

test('a listener that throws takes its module out, and the others hear of it', () => {
  const { chart, charts } = setup('a', 'b');
  const heard = vi.fn<() => void>();
  charts[0]!.watchOptions(({ grid }) => {
    if (!grid) {
      throw new Error('boom');
    }
  });
  charts[1]!.watchOptions(heard);
  chart.page.set({ ...chart.page.current, grid: false });
  expect(codes(chart)).toEqual(['module-failed a']);
  expect(heard).toHaveBeenCalledTimes(2);
});
