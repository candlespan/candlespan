import { expect, test, vi } from 'vitest';
import type { ModuleEntry } from '../../../src/module-types.ts';
import { elementNames, FakeChart, fakeModule, fullModule, labels, lazy } from '../../helpers/fake-module.ts';

test('a lazy entry attaches when it arrives, at its place in the list', async () => {
  const chart = new FakeChart();
  const a = lazy();
  chart.host.set([a.entry, fullModule('b')]);
  expect(labels(chart.host)).toEqual([['b'], ['b']]);
  const { changes } = chart;
  await a.arrive(fullModule('a'));
  expect(labels(chart.host)).toEqual([['a', 'b'], ['a'], ['b']]);
  expect(elementNames(chart.host)).toEqual(['a', 'b']);
  expect(chart.changes).toBe(changes + 1);
  expect(chart.host.failed).toEqual([]);
});

test('two that arrive in the wrong order', async () => {
  const { host } = new FakeChart();
  const [a, b] = [lazy(), lazy()];
  host.set([a.entry, b.entry]);
  await b.arrive(fullModule('b'));
  expect(labels(host)).toEqual([['b'], ['b']]);
  await a.arrive(fullModule('a'));
  expect(labels(host)).toEqual([['a', 'b'], ['a'], ['b']]);
});

test('one that arrives after set removed it, or after destroy, is never attached', async () => {
  const chart = new FakeChart();
  const [a, b, c] = [lazy(), lazy(), lazy()];
  const [moduleA, moduleB] = [fullModule('a'), fullModule('b')];
  chart.host.set([a.entry, b.entry, c.entry]);
  chart.host.set([b.entry]);
  const { changes } = chart;
  await a.arrive(moduleA);
  await c.fail(new Error('offline'));
  expect(chart.changes).toBe(changes);
  chart.host.destroy();
  await b.arrive(moduleB);
  expect([moduleA.charts, moduleB.charts]).toEqual([[], []]);
  expect(chart.errors).toEqual([]);
});

test('one that left while loading and came back: the first answer is not used', async () => {
  const { host } = new FakeChart();
  const answers: ((module: ReturnType<typeof fullModule>) => void)[] = [];
  const entry = () => new Promise<ReturnType<typeof fullModule>>((resolve) => answers.push(resolve));
  host.set([entry]);
  host.set([]);
  host.set([entry]);
  const old = fullModule('old');
  answers[0]!(old);
  answers[1]!(fullModule('new'));
  await vi.waitFor(() => expect(labels(host)).toEqual([['new'], ['new']]));
  expect(old.charts).toEqual([]);
});

test('the function runs once per host while the entry stays', async () => {
  const [one, two] = [new FakeChart(), new FakeChart()];
  const a = lazy();
  one.host.set([a.entry]);
  one.host.set([fullModule('b'), a.entry]);
  await a.arrive(fullModule('a'));
  one.host.set([a.entry]);
  expect(a.entry).toHaveBeenCalledTimes(1);
  two.host.set([a.entry]);
  expect(a.entry).toHaveBeenCalledTimes(2);
});

test('a rejected promise, a function that throws, and a result that is no module', async () => {
  const cause = new Error('offline');
  const noModule = new TypeError(
    "What was loaded is no module. Return the module itself, as in import('./volume.js').then(({ volume }) => volume())",
  );
  const wrong: [string, () => unknown, unknown][] = [
    ['rejects', () => Promise.reject(cause), cause],
    [
      'throws',
      () => {
        throw cause;
      },
      cause,
    ],
    // What `() => import('./volume')` gives.
    ['no module', () => Promise.resolve({ default: fullModule('a') }), noModule],
    ['nothing', () => undefined, noModule],
  ];
  for (const [, entry, expected] of wrong) {
    const chart = new FakeChart();
    chart.host.set([entry as ModuleEntry, fullModule('b')]);
    await vi.waitFor(() => expect(chart.host.failed).toEqual(['module']));
    expect(labels(chart.host)).toEqual([['b'], ['b']]);
    expect(chart.errors).toMatchObject([{ code: 'module-failed', cause: expected }]);
    // The same function is not asked again.
    chart.host.set([fullModule('c'), entry as ModuleEntry]);
    expect(chart.host.failed).toEqual(['module']);
    expect(chart.errors).toHaveLength(1);
  }
});

test('a new function tries again', async () => {
  const chart = new FakeChart();
  const [first, second] = [lazy(), lazy()];
  chart.host.set([first.entry]);
  await first.fail(new Error('offline'));
  expect(chart.host.failed).toEqual(['module']);
  chart.host.set([second.entry]);
  expect(chart.host.failed).toEqual([]);
  await second.arrive(fullModule('a'));
  expect(labels(chart.host)).toEqual([['a'], ['a']]);
});

test('one that arrives and throws in attach fails under its own name', async () => {
  const chart = new FakeChart();
  const a = lazy();
  chart.host.set([a.entry]);
  await a.arrive(
    fakeModule('volume', () => {
      throw new Error('boom');
    }),
  );
  expect(chart.host.failed).toEqual(['volume']);
  expect(chart.errors).toHaveLength(1);
});

test('one that takes itself off the list while it attaches is cleaned up', async () => {
  const chart = new FakeChart();
  const a = lazy();
  chart.host.set([a.entry]);
  const module = fakeModule('a', () => chart.host.set([]));
  await a.arrive(module);
  expect(module.cleanup).toHaveBeenCalledTimes(1);
  expect(chart.host.failed).toEqual([]);
});
