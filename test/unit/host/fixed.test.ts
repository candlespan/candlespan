// What a page does not let traders change.
import { expect, test, vi } from 'vitest';
import type { ChartModule, ModuleChart } from '../../../src/module-types.ts';
import { FakeChart } from '../../helpers/fake-module.ts';

interface Size {
  width: number;
  on: boolean;
}

function sized(name = 'size') {
  const charts: ModuleChart<Size>[] = [];
  const module: ChartModule<string, never, Size> = {
    name,
    settings: {
      width: { type: 'number', label: 'Width', default: 1, min: 1, max: 10 },
      on: { type: 'switch', label: 'On', default: false },
    },
    attach: (chart) => void charts.push(chart),
  };
  return { module, settings: () => charts.at(-1)!.settings };
}

/** A chart in which the trader has a width of 4. */
function setup(...others: ReturnType<typeof sized>[]) {
  const chart = new FakeChart();
  const size = sized();
  chart.host.kept.put('layout', 'size', { width: 4 });
  chart.host.set([size, ...others].map(({ module }) => module));
  return { chart, kept: chart.host.kept, settings: size.settings() };
}
const messages = ({ errors }: FakeChart) => errors.map(({ code, message }) => `${code} ${message}`);

test('the value of the page counts, and what is stored stays', () => {
  const { chart, kept, settings } = setup();
  settings.setDefaults({ width: 2 });
  expect(settings.now.width).toBe(4);
  kept.setFixed(['size.width']);
  expect([settings.now.width, settings.from.width]).toEqual([2, 'page']);
  expect(kept.saved).toEqual({ layout: { size: { width: 4 } } });
  expect(messages(chart)).toEqual([]);
  kept.setFixed([]);
  expect([settings.now.width, settings.from.width]).toEqual([4, 'layout']);
});

test('set throws and changes nothing, also next to a key that fits', () => {
  const { kept, settings } = setup();
  kept.setFixed(['size.width']);
  const { now } = settings;
  expect(() => settings.set({ width: 5, on: true })).toThrow('size: "width" is fixed by the page');
  expect(() => settings.set({ width: undefined })).toThrow('size: "width" is fixed by the page');
  expect(settings.now).toBe(now);
  expect(kept.saved).toEqual({ layout: { size: { width: 4 } } });
  settings.set({ on: true });
  expect(settings.now).toEqual({ width: 1, on: true });
});

test('the page can still change it', () => {
  const { kept, settings } = setup();
  kept.setFixed(['size.width']);
  const heard = vi.fn<() => void>();
  settings.watch(heard);
  settings.setDefaults({ width: 3 });
  expect(settings.now.width).toBe(3);
  expect(heard).toHaveBeenCalledTimes(2);
});

test('only a module with other values or fixed names hears of it', () => {
  const other = sized('other');
  const { kept, settings } = setup(other);
  const [heard, others] = [vi.fn<() => void>(), vi.fn<() => void>()];
  settings.watch(heard);
  other.settings().watch(others);
  kept.setFixed(['size.on', 'elsewhere.width']);
  expect([heard, others].map(({ mock }) => mock.calls.length)).toEqual([2, 1]);
  expect([settings.fixed, other.settings().fixed]).toEqual([['on'], []]);
  kept.setFixed(['size.width', 'size.on']);
  expect([heard, others].map(({ mock }) => mock.calls.length)).toEqual([3, 1]);
});

test('a module that comes later never sees what the trader had', () => {
  const chart = new FakeChart();
  chart.host.kept.put('layout', 'size', { width: 4 });
  chart.host.kept.setFixed(['size.width']);
  const seen: number[] = [];
  const { module } = sized();
  chart.host.set([
    {
      ...module,
      attach: ({ settings }: ModuleChart<Size>) => settings.watch(() => void seen.push(settings.now.width)),
    },
  ]);
  expect(seen).toEqual([1]);
});

test('a name that is wrong is reported once for each list, and one of a module that is not there never', () => {
  const plain: ChartModule = { name: 'plain', attach() {} };
  const { chart, kept } = setup({ module: plain as never, settings: () => null as never });
  const error = 'module-error Module "size": "fixed" has "size.widht", and there is no such setting';
  kept.setFixed(['size.widht', 'gone.width', 'sizes.width']);
  expect(messages(chart)).toEqual([error]);
  kept.setFixed(['size.widht', 'gone.width', 'sizes.width']);
  chart.host.set([]);
  chart.host.set([sized().module, plain]);
  expect(messages(chart)).toEqual([error]);
  kept.setFixed(['size.widht']);
  expect(messages(chart)).toEqual([error, error]);
});

test('a module without settings hears of its name when it joins', () => {
  const chart = new FakeChart();
  chart.host.kept.setFixed(['plain.width']);
  chart.host.set([{ name: 'plain', attach() {} }]);
  expect(messages(chart)).toEqual([
    'module-error Module "plain": "fixed" has "plain.width", and there is no such setting',
  ]);
});
