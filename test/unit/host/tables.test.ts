import { expect, test } from 'vitest';
import type { ChartModule, ModuleChart, ModuleTable } from '../../../src/module-types.ts';
import { FakeChart, fakeModule } from '../../helpers/fake-module.ts';

interface LevelSettings {
  width: number;
  prices: readonly number[];
}

function levels(name: string, charts: ModuleChart<LevelSettings>[] = []): ChartModule<string, never, LevelSettings> {
  return {
    name,
    title: `Title of ${name}`,
    settings: {
      width: { type: 'number', label: 'Width', default: 1, max: 10 },
      prices: { default: [], read: (value) => value as number[] },
    },
    attach: (chart) => void charts.push(chart),
  };
}

function setup() {
  const chart = new FakeChart();
  const form = fakeModule('form');
  const heard: (readonly ModuleTable[])[] = [];
  chart.host.set([form]);
  form.charts[0]!.whole.settings.watchTables((tables) => void heard.push(tables));
  return { chart, form, heard, names: () => heard.map((tables) => tables.map(({ name }) => name)) };
}

test('the modules that a form can show, in the order of the list, also one that adds nothing and comes later', async () => {
  const { chart, form, heard, names } = setup();
  const [a, b] = [levels('a'), levels('b')];
  chart.host.set([b, form, fakeModule('plain'), a]);
  expect(names()).toEqual([[], ['b', 'a']]);
  expect(heard[1]![0]).toMatchObject({ title: 'Title of b', fields: { width: { label: 'Width' } } });
  expect(Object.keys(heard[1]![0]!.fields)).toEqual(['width']);
  const lazy = levels('lazy');
  chart.host.set([b, form, async () => lazy]);
  await chart.host.ready();
  expect(names().slice(2)).toEqual([['b'], ['b', 'lazy']]);
  expect(heard[3]![0]).toBe(heard[1]![0]);
});

test('what the form sets is what the module has, and it hears of what others set', () => {
  const { chart, form, heard } = setup();
  const charts: ModuleChart<LevelSettings>[] = [];
  chart.host.set([form, levels('a', charts)]);
  const { settings } = heard[1]![0]!;
  let widths: unknown[] = [];
  settings.watch(() => void widths.push(settings.now.width));
  settings.set({ width: 4 });
  expect(charts[0]!.settings.now.width).toBe(4);
  charts[0]!.settings.set({ width: 5 });
  expect(widths).toEqual([1, 4, 5]);
  expect(() => settings.set({ width: 11 })).toThrow('At most 10');
  chart.host.kept.setFixed(['a.width']);
  expect(settings.fixed).toEqual(['width']);
  widths = [];
  chart.host.set([]);
  settings.set({ width: 6 });
  expect(widths).toEqual([]);
});

test('a listener that takes a module out: the others hear only of the newest list', () => {
  const { chart, form, names } = setup();
  const first = fakeModule('first');
  chart.host.set([first, form]);
  let before = 0;
  first.charts[0]!.whole.settings.watchTables(({ length }) => {
    if (length > before) {
      chart.host.set([first, form]);
    }
    before = length;
  });
  chart.host.set([first, form, levels('a')]);
  expect(names().at(-1)).toEqual([]);
});
