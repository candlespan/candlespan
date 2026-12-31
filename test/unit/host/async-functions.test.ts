import { afterEach, beforeEach, expect, test, vi } from 'vitest';
import { FormatFailure } from '../../../src/chart/price-format.ts';
import type { Frame, Hit, ModuleChart, PointerAt } from '../../../src/module-types.ts';
import { element, FakeChart, fakeModule, labels, row } from '../../helpers/fake-module.ts';
import type { PlainLayer } from '../../helpers/plain-layer.ts';

// A function that returns a promise fits a type that returns nothing, so all of these compile.

const log = vi.spyOn(console, 'error');
const unhandled: unknown[] = [];
const keep = (reason: unknown) => void unhandled.push(reason);
beforeEach(() => {
  log.mockReset().mockImplementation(() => {});
  process.on('unhandledRejection', keep);
});
afterEach(() => {
  process.off('unhandledRejection', keep);
  expect(unhandled.splice(0)).toEqual([]);
  expect(log).not.toHaveBeenCalled();
});

/** After this the process has heard of every promise that nobody listens to. */
const settle = () => new Promise((resolve) => setTimeout(resolve, 10));

const gone = new Error('worker gone');
const reject = async (): Promise<never> => {
  await null;
  throw gone;
};

const button = (run: () => void): Partial<PlainLayer> => ({
  legend: () => ({ label: 'a', values: [], actions: [{ icon: 'remove', label: 'Remove', run }] }),
});
const press = ({ host }: FakeChart) => host.panes[0]!.layers[0]!.legend!(0)!.actions![0]!.run(element('button'));

const withItem = (run: () => void): Partial<PlainLayer> => ({
  hit: () => ({ distance: 0, items: () => [{ key: 'a', label: 'A', run }] }),
});
const itemsOf = ({ host }: FakeChart) => {
  const [hit] = host.panes[0]!.layers[0]!.hit!({} as PointerAt, {} as Frame) as readonly Hit[];
  return (hit!.items as Extract<Hit['items'], (...given: never) => unknown>)({} as PointerAt);
};
const pick = (chart: FakeChart) => itemsOf(chart)[0]!.run();

const places: [string, (chart: ModuleChart, act: () => Promise<void>) => void, (chart: FakeChart) => void][] = [
  ['update', ({ main }, act) => void main.addLayer(row('a', { update: act })), (chart) => chart.frame()],
  ['draw', ({ main }, act) => void main.addLayer(row('a', { draw: act })), (chart) => chart.frame()],
  ['watch', ({ watch, main }, act) => (main.addLayer(row('a')), watch(act)), () => {}],
  ['run', ({ main }, act) => void main.addLayer(row('a', button(act))), press],
  ['run of a menu item', ({ main }, act) => void main.addLayer(row('a', withItem(act))), pick],
  [
    'items of a hit',
    ({ main }, act) => void main.addLayer(row('a', { hit: () => ({ distance: 0, items: act as never }) })),
    (chart) => expect(itemsOf(chart)).toEqual([]),
  ],
];

for (const [place, attach, act] of places) {
  test(`an async ${place} that rejects is a failure of the module`, async () => {
    const chart = new FakeChart();
    const bad = fakeModule('bad', (own) => attach(own, reject));
    chart.host.set([bad, fakeModule('good', ({ main }) => void main.addLayer(row('good')))]);
    act(chart);
    expect(chart.host.failed).toEqual([]);
    await settle();
    expect(chart.host.failed).toEqual(['bad']);
    expect(labels(chart.host)).toEqual([['good']]);
    expect(chart.errors).toMatchObject([{ code: 'module-failed', module: 'bad', cause: gone }]);
    expect(bad.cleanup).toHaveBeenCalledTimes(1);
  });

  test(`an async ${place} that goes well is allowed`, async () => {
    const chart = new FakeChart();
    let done = 0;
    chart.host.set([fakeModule('a', (own) => attach(own, async () => void (await null, done++)))]);
    act(chart);
    await settle();
    expect(done).toBeGreaterThan(0);
    expect([chart.host.failed, chart.errors]).toEqual([[], []]);
  });
}

test('an async cleanup that rejects, and what rejects after its module has left, are only logged', async () => {
  const chart = new FakeChart();
  chart.host.set([{ name: 'a', attach: () => reject }, fakeModule('b', ({ watch }) => watch(reject))]);
  chart.host.set([]);
  await settle();
  expect(chart.errors).toEqual([]);
  const logged = log.mock.calls.splice(0).map(([message, cause]) => [message, cause === gone]);
  expect(logged.sort()).toEqual(
    ['a', 'b'].map((name) => [`candlespan: Module "${name}" failed after it was removed`, true]),
  );
});

test('a page that answers every failure with a module that rejects at once does not block itself', async () => {
  const chart = new FakeChart();
  let lists = 0;
  const create = () => [fakeModule(`${lists++}`, ({ watch }) => watch(reject))];
  chart.on.report = () => chart.host.set(create());
  chart.host.set(create());
  // All of it is microtasks, and this task would never have its turn.
  await settle();
  expect(lists).toBeGreaterThan(1);
  chart.on.report = () => {};
  await settle();
  expect(chart.host.failed).toHaveLength(1);
});

test('a price format of the page that throws in an async draw is no failure of the module', async () => {
  const chart = new FakeChart();
  const failure = new FormatFailure(gone, '1.00');
  chart.formatPrice = () => {
    throw failure;
  };
  const draw = async ({ main }: ModuleChart) => void main.format(1);
  chart.host.set([fakeModule('a', (own) => void own.main.addLayer(row('a', { draw: () => draw(own) })))]);
  chart.frame();
  await settle();
  expect([chart.host.failed, chart.errors]).toEqual([[], []]);
  expect(chart.formatFailures).toEqual([failure]);
});
