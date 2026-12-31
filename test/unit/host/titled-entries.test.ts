// Entries { title, load }, and what the messages of the chart call a module.
import { expect, test, vi } from 'vitest';
import { checkModules } from '../../../src/host/entries.ts';
import type { AnyModule, ChartModule, ModuleEntry } from '../../../src/module-types.ts';
import { FakeChart, fakeModule, fullModule, labels, lazy } from '../../helpers/fake-module.ts';

const fail = (): never => {
  throw new Error('boom');
};

test('loading until the module is attached, then nothing', async () => {
  const chart = new FakeChart();
  const [orders, plain] = [lazy(), lazy()];
  chart.host.set([{ title: 'Orders', load: orders.entry }, plain.entry]);
  // A function has nothing to call it by.
  expect(chart.host.loading).toEqual(['Orders']);
  expect(chart.changes).toBe(1);
  // Also for one that adds nothing: the chart has to hear that the message is gone.
  await orders.arrive(fakeModule('orders'));
  expect(chart.host.loading).toEqual([]);
  expect(chart.host.failed).toEqual([]);
  expect(chart.changes).toBe(2);
});

test('an empty title is none: ": loading" would be about nothing', () => {
  const { host } = new FakeChart();
  host.set([{ title: '', load: lazy().entry }]);
  expect(host.loading).toEqual([]);
});

test('it loads already while a module before it attaches, which can make the chart draw', () => {
  const { host } = new FakeChart();
  let seen: readonly string[] = [];
  host.set([fakeModule('a', () => void (seen = host.loading)), { title: 'Orders', load: lazy().entry }]);
  expect(seen).toEqual(['Orders']);
});

test('several that load: in the order of the list', async () => {
  const { host } = new FakeChart();
  const [a, b, c] = [lazy(), lazy(), lazy()];
  const entries = [
    { title: 'A', load: a.entry },
    { title: 'B', load: b.entry },
    { title: 'C', load: c.entry },
  ];
  host.set(entries);
  host.set([...entries].reverse());
  expect(host.loading).toEqual(['C', 'B', 'A']);
  await b.arrive(fullModule('b'));
  expect(host.loading).toEqual(['C', 'A']);
  expect(labels(host)).toEqual([['b'], ['b']]);
});

test('a load that rejects, and one that gives no module: failed has the title', async () => {
  for (const load of [() => Promise.reject(new Error('404')), async () => ({ orders: fullModule('orders') }), fail]) {
    const chart = new FakeChart();
    chart.host.set([{ title: 'Orders', load } as unknown as ModuleEntry]);
    await vi.waitFor(() => expect(chart.host.failed).toEqual(['Orders']));
    expect(chart.host.loading).toEqual([]);
    expect(chart.errors).toMatchObject([
      { code: 'module-failed', message: expect.stringMatching(/^The module "Orders" could not be loaded: /) },
    ]);
    expect(chart.errors[0]!.module).toBeUndefined();
  }
});

test('the title of the entry goes before the one of the module, that before the name', async () => {
  const failing = (title?: unknown) => ({ ...fakeModule('trading', fail), title }) as ChartModule;
  const load = async () => failing('Trading');
  const entries: ModuleEntry[] = [
    { title: 'Orders', load },
    load,
    failing('Trading'),
    failing(),
    failing(''),
    failing(5),
  ];
  const chart = new FakeChart();
  chart.host.set(entries);
  await vi.waitFor(() =>
    expect(chart.host.failed).toEqual(['Orders', 'Trading', 'Trading', 'trading', 'trading', '5']),
  );
  // For the page it stays the name.
  expect(chart.errors.map(({ module }) => module)).toEqual(entries.map(() => 'trading'));
  expect(new Set(chart.errors.map(({ message }) => message))).toEqual(new Set(['Module "trading" failed: boom']));
});

test('a module that has a method load is a module', () => {
  const { host } = new FakeChart();
  const load = vi.fn(async () => fullModule('other'));
  const module = { ...fullModule('orders'), title: 'Orders', load };
  host.set([module]);
  expect(labels(host)).toEqual([['orders'], ['orders']]);
  expect(host.loading).toEqual([]);
  expect(load).not.toHaveBeenCalled();
});

test('load is called on its entry', async () => {
  const { host } = new FakeChart();
  class Entry {
    readonly title = 'Orders';
    readonly module = fullModule('orders');
    async load() {
      return this.module;
    }
  }
  host.set([new Entry()]);
  await vi.waitFor(() => expect(labels(host)).toEqual([['orders'], ['orders']]));
  expect(host.failed).toEqual([]);
});

test('the entry leaves while it loads: nothing is attached, no message', async () => {
  const chart = new FakeChart();
  const [late, broken] = [lazy(), lazy()];
  chart.host.set([
    { title: 'Orders', load: late.entry },
    { title: 'Alerts', load: broken.entry },
  ]);
  chart.host.set([]);
  expect(chart.host.loading).toEqual([]);
  const module = fullModule('orders');
  await late.arrive(module);
  await broken.fail(new Error('404'));
  expect(module.charts).toEqual([]);
  expect([chart.host.loading, chart.host.failed, chart.errors]).toEqual([[], [], []]);
});

test('wrong entries throw the new message', () => {
  const load = async () => fullModule('orders');
  const wrong = [{ load }, { title: 1, load }, { title: 'x' }, { title: 'x', load: 5 }, null];
  const message = 'An entry of "modules" has to be a module, a function that loads one, or { title, load }';
  for (const entry of wrong) {
    expect(() => checkModules([entry as ModuleEntry])).toThrow(new TypeError(message));
  }
  expect(() => checkModules([{ title: 'x', load }, load, fullModule('a')])).not.toThrow();
});

test('the same entry stays, a new object with the same content loads again', async () => {
  const { host } = new FakeChart();
  const load = vi.fn(async () => fullModule('orders'));
  const entry = { title: 'Orders', load };
  host.set([entry]);
  host.set([fullModule('a'), entry]);
  await vi.waitFor(() => expect(host.loading).toEqual([]));
  host.set([entry]);
  expect(load).toHaveBeenCalledTimes(1);
  host.set([{ ...entry }]);
  expect(load).toHaveBeenCalledTimes(2);
  expect(host.loading).toEqual(['Orders']);
});

test('a title that cannot be read is a failure like any other, also of a module that is loaded', async () => {
  const chart = new FakeChart();
  const broken = (name: string): AnyModule => ({
    name,
    get title(): string {
      throw new Error('boom');
    },
    attach() {},
  });
  const late = lazy();
  const good = fakeModule('good');
  chart.host.set([broken('bad'), late.entry, good]);
  expect([chart.host.failed, good.charts.length]).toEqual([['bad'], 1]);
  await late.arrive(broken('late'));
  expect(chart.host.failed).toEqual(['bad', 'late']);
  expect(chart.errors.map(({ code, message }) => `${code} ${message}`)).toEqual(
    ['bad', 'late'].map((name) => `module-failed Module "${name}" failed: boom`),
  );
  await expect(chart.host.ready()).rejects.toBe(chart.errors[0]);
});
