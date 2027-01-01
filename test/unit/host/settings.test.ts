import { expect, test, vi } from 'vitest';
import type { AnyModule, ModuleChart } from '../../../src/module-types.ts';
import { FakeChart, lazy } from '../../helpers/fake-module.ts';

type Settings = ModuleChart<any>['settings'];
const size = (max = 10) => ({ type: 'number', label: 'Size', default: 1, max }) as const;

/** A module `a` with one setting. `settings` is what its last `attach` got. */
function setup(table: unknown = { size: size() }, attach: (chart: ModuleChart<any>) => unknown = () => {}) {
  const own = { settings: undefined as unknown as Settings };
  const create = (with_: unknown = table, name = 'a') =>
    ({
      name,
      settings: with_,
      attach(chart: ModuleChart<any>) {
        own.settings = chart.settings;
        return attach(chart);
      },
    }) as AnyModule;
  const chart = new FakeChart();
  const messages = () => chart.errors.map(({ code, message }) => `${code}: ${message}`);
  return { chart, host: chart.host, own, create, messages };
}

test('a module reads and sets, and hears of it', () => {
  const heard: unknown[] = [];
  const { host, own, create } = setup(undefined, ({ settings }) => settings.watch(() => heard.push(settings.now.size)));
  host.set([create()]);
  const { set } = own.settings;
  set({ size: 5 });
  set({ size: 5 });
  own.settings.setDefaults({ size: 7 });
  set({ size: undefined }, 'layout');
  expect(heard).toEqual([1, 5, 7]);
  expect(own.settings.from).toEqual({ size: 'page' });
});

test('a module that leaves and comes back as a new object', () => {
  const { host, own, create } = setup({ size: size(), other: size() });
  host.set([create()]);
  own.settings.set({ size: 5 });
  own.settings.setDefaults({ other: 3 });
  host.set([create()]);
  expect(own.settings.now).toEqual({ size: 5, other: 1 });
  host.set([]);
  host.set([create()]);
  expect(own.settings.now).toEqual({ size: 5, other: 1 });
});

test('it comes back with narrower limits, and then with the old ones', () => {
  const { host, own, create, messages } = setup();
  const seen = [20, 10, 20].map((max) => {
    host.set([create({ size: size(max) })]);
    if (max === 20 && !messages().length) {
      own.settings.set({ size: 12 });
    }
    return own.settings.now.size;
  });
  expect(seen).toEqual([12, 1, 12]);
  expect(messages()).toEqual(['module-error: Module "a": The stored "size" is not used: At most 10']);
});

test('a module that loads later, or has failed in attach after a set, finds its value when it is there', async () => {
  let fails = true;
  const { host, own, create, messages } = setup(undefined, ({ settings }) => {
    if (fails) {
      settings.set({ size: 5 });
    }
    if (fails) {
      throw new Error('boom');
    }
  });
  host.set([create()]);
  expect(messages()).toEqual(['module-failed: Module "a" failed: boom']);
  fails = false;
  const later = lazy();
  host.set([later.entry]);
  await later.arrive(create());
  expect(own.settings.now).toEqual({ size: 5 });
});

test('two charts with one module: each has its own', () => {
  const [one, two] = [setup(), setup()];
  const module = one.create();
  one.host.set([module]);
  const { settings } = one.own;
  two.host.set([module]);
  one.own.settings.set({ size: 5 });
  expect([settings.now.size, one.own.settings.now.size]).toEqual([1, 5]);
});

test('a listener that calls set: every listener ends on the last value', () => {
  const heard: number[][] = [[], []];
  const { host, own, create } = setup(undefined, ({ settings }) => {
    settings.watch(() => {
      heard[0]!.push(settings.now.size);
      if (settings.now.size < 3) {
        settings.set({ size: 3 });
      }
    });
    settings.watch(() => heard[1]!.push(settings.now.size));
  });
  host.set([create()]);
  own.settings.set({ size: 2 });
  expect(heard.map((each) => each.at(-1))).toEqual([3, 3]);
});

test('a listener that throws: module-failed, the chart and the others go on, the value stays', () => {
  let fails = true;
  const { host, own, create, messages } = setup(undefined, ({ settings }) => {
    settings.watch(() => {
      if (fails && settings.now.size === 5) {
        throw new Error('boom');
      }
    });
  });
  const other = create({ size: size() }, 'b');
  host.set([other, create()]);
  own.settings.set({ size: 5 });
  expect(messages()).toEqual(['module-failed: Module "a" failed: boom']);
  expect(host.failed).toEqual(['a']);
  fails = false;
  host.set([other, create()]);
  expect(own.settings.now).toEqual({ size: 5 });
});

test('two tables under one name', () => {
  const { host, own, create, messages } = setup();
  const first = create();
  const without = create(null, 'a');
  Object.assign(without, { settings: undefined });
  host.set([first]);
  const { settings } = own;
  host.set([first, create(), without]);
  expect(messages()).toEqual(['module-failed: Module "a" failed: another module with this name has settings too']);
  expect(host.failed).toEqual(['a']);
  settings.set({ size: 5 });
  expect(settings.now.size).toBe(5);
});

test('a wrong table, and one whose getter throws: only this module is gone', () => {
  const { host, create, messages } = setup();
  const throwing = {
    get size() {
      throw new Error('no table');
    },
  };
  host.set([create({ size: { ...size(), default: 11 } }, 'wrong'), create(throwing, 'throwing'), create()]);
  expect(messages()).toEqual([
    'module-failed: Module "wrong" failed: The default of "size" cannot be used: At most 10',
    'module-failed: Module "throwing" failed: no table',
  ]);
  expect(host.failed).toEqual(['wrong', 'throwing']);
});

test('a read that takes its own module out of the list', () => {
  const attach = vi.fn();
  const { host, create, messages } = setup(undefined, attach);
  const read = (value: unknown) => {
    host.set([]);
    return value;
  };
  host.set([create({ size: { default: 1, read } })]);
  expect(attach).not.toHaveBeenCalled();
  host.set([create()]);
  expect(attach).toHaveBeenCalledTimes(1);
  expect(messages()).toEqual([]);
});

test('the cleanup can still set, afterwards nothing does', () => {
  const heard = vi.fn();
  const { host, own, create } = setup(undefined, ({ settings }) => {
    settings.watch(heard);
    return () => settings.set({ size: 4 });
  });
  host.set([create()]);
  const old = own.settings;
  host.set([]);
  old.set({ size: 6 });
  old.setDefaults({ size: 7 });
  old.watch(heard);
  expect(heard).toHaveBeenCalledTimes(1);
  expect(old.now).toEqual({ size: 4 });
  host.set([create()]);
  expect(own.settings.now).toEqual({ size: 4 });
});

test('one that leaves while it is attached: its cleanup can still set, and the name is free', () => {
  const { host, own, create, messages } = setup(undefined, ({ settings }) => {
    if (settings.now.size === 1) {
      host.set([]);
    }
    return () => settings.set({ size: 4 });
  });
  host.set([create()]);
  host.set([create()]);
  expect(own.settings.now).toEqual({ size: 4 });
  expect(messages()).toEqual([]);
});

test('without a table: settings.now is {}, and set of any name throws', () => {
  const caught: unknown[] = [];
  const { host, create, messages } = setup(undefined, ({ settings }) => {
    caught.push(settings.now);
    try {
      settings.set({ size: 5 });
    } catch (error) {
      caught.push(String(error));
    }
  });
  const module = create();
  Object.assign(module, { settings: undefined });
  host.set([module]);
  expect(caught).toEqual([{}, 'TypeError: a: unknown setting "size"']);
  expect(messages()).toEqual([]);
});
