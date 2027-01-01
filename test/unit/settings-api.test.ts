import { expect, test } from 'vitest';
import type { ChartModule, ModuleSettings, SettingsApi } from '../../src/module-types.ts';
import { settingsApi } from '../../src/settings-api.ts';
import { FakeChart } from '../helpers/fake-module.ts';

interface Size {
  size: number;
}

function setup() {
  let own!: ModuleSettings<Size>;
  const module: ChartModule<'levels', SettingsApi<Size>, Size> = {
    name: 'levels',
    settings: { size: { type: 'number', label: 'Size', default: 1 } },
    attach(chart) {
      own = chart.settings;
      return { api: settingsApi(chart) };
    },
  };
  const chart = new FakeChart();
  chart.host.set([module]);
  const api = chart.host.apis.levels as SettingsApi<Size>;
  return { chart, own, api, messages: () => chart.errors.map(({ message }) => message) };
}

test('watch: at once, after set, after update, after the module itself, and not after its end', () => {
  const { own, api } = setup();
  const heard: string[] = [];
  const end = api.watch(() => heard.push(`${api.from.size} ${api.now.size}`));
  api.update({ size: 2 });
  api.set({ size: 3 });
  own.set({ size: 4 });
  end();
  api.set({ size: 5 });
  expect(heard).toEqual(['page 1', 'page 2', 'layout 3', 'layout 4']);
});

test('the same function twice has two ends', () => {
  const { api } = setup();
  let calls = 0;
  const listener = () => void calls++;
  const [first] = [api.watch(listener), api.watch(listener)];
  api.set({ size: 2 });
  first!();
  first!();
  api.set({ size: 3 });
  expect(calls).toBe(2 + 2 + 1);
});

test('a listener of the page that throws', () => {
  const { chart, api, messages } = setup();
  const heard: number[] = [];
  api.watch(() => {
    if (api.now.size > 1) {
      throw new Error('boom');
    }
  });
  api.watch(() => heard.push(api.now.size));
  api.set({ size: 2 });
  expect(messages()).toEqual(['Module "levels": A listener of the settings threw: boom']);
  expect(heard).toEqual([1, 2]);
  expect(chart.host.failed).toEqual([]);
});

test('a listener that calls set or its own end in the middle: all others end on the last value', () => {
  const { api } = setup();
  const heard: number[] = [];
  let end = () => {};
  api.watch(() => {
    if (api.now.size === 2) {
      end();
    }
    if (api.now.size < 3) {
      api.set({ size: 3 });
    }
  });
  api.set({ size: undefined });
  let ended = 0;
  end = api.watch(() => ended++);
  api.watch(() => heard.push(api.now.size));
  api.set({ size: 2 });
  expect(heard.at(-1)).toBe(3);
  expect([ended, api.now.size]).toEqual([1, 3]);
});

test('update lies below set, and Default shows it', () => {
  const { api } = setup();
  api.set({ size: 5 });
  api.update({ size: 7 });
  expect(api.now.size).toBe(5);
  api.set({ size: undefined });
  expect(api.now.size).toBe(7);
});

test('after the module has left', () => {
  const { chart, api } = setup();
  api.set({ size: 5 });
  chart.host.set([]);
  api.set({ size: 6 });
  expect(api.now.size).toBe(5);
});
