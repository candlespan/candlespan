import { afterEach, beforeEach, expect, test, vi } from 'vitest';
import type { ScaleSetting } from '../../../src/module-types.ts';
import { percent } from '../../../src/scale/percent.ts';
import { LINEAR } from '../../../src/scale/scale-in-use.ts';
import { logarithm } from '../../../src/scales/logarithm.ts';
import { FakeChart, fakeModule } from '../../helpers/fake-module.ts';
import { logScale } from '../../helpers/log-scale.ts';

const log = vi.spyOn(console, 'error');
beforeEach(() => void log.mockReset().mockImplementation(() => {}));

afterEach(() => expect(log).not.toHaveBeenCalled());

test('the last module in the list counts with its whole setting', () => {
  const chart = new FakeChart();
  const { host } = chart;
  expect(host.scale).toBe(LINEAR);
  const [a, b] = [logScale(), fakeModule('b', ({ setScale }) => setScale({}))];
  host.set([a, b]);
  expect(host.scale.logarithm).toBeUndefined();
  host.set([a]);
  expect(host.scale.logarithm!.to(Math.E)).toBe(1);
  // The chart hears of a change.
  const { changes } = chart;
  a.set({ logarithm: undefined });
  expect([host.scale.logarithm, chart.changes]).toEqual([undefined, changes + 1]);
});

test('null, and after the module has left', () => {
  const chart = new FakeChart();
  const { host } = chart;
  const [a, b] = [logScale(), logScale()];
  host.set([a, b]);
  b.set({});
  expect(host.scale.logarithm).toBeUndefined();
  // No wish, and not a linear scale.
  b.set(null);
  expect(host.scale.logarithm).toBeDefined();
  host.set([]);
  expect(host.scale).toBe(LINEAR);
  const { changes } = chart;
  a.set({ logarithm });
  a.set(undefined as never);
  expect([host.scale, chart.changes, chart.errors]).toEqual([LINEAR, changes, []]);
});

for (const [what, setting] of Object.entries({
  'no functions': { logarithm: {} },
  'no ticks': { logarithm: { to: Math.log, from: Math.exp } },
  'no object': { logarithm: 'log' },
  null: { logarithm: null },
  'no setting': undefined,
  'labels of a later version': { labels: 'index' },
  'labels that are no text': { labels: 5 },
  'labels as a word': { labels: 'percent' },
  'labels that can do nothing': { labels: { name: 'percent' } },
  'labels that only look like ours': {
    labels: {
      name: 'percent',
      count: () => {
        throw new Error('boom');
      },
    },
  },
  'no labels': { labels: null },
  'a day that is none': { labels: percent, since: '12.03.2026' },
  'a day that its month does not have': { since: '2026-02-30' },
  'a day as a number': { since: 5 },
  'no day': { since: null },
})) {
  test(`${what}: module-failed, and the others stay`, () => {
    const chart = new FakeChart();
    chart.host.set([logScale(), fakeModule('bad', ({ setScale }) => setScale(setting as unknown as ScaleSetting))]);
    expect(chart.host.scale.logarithm).toBeDefined();
    expect(chart.host.failed).toEqual(['bad']);
    expect(chart.errors).toMatchObject([{ code: 'module-failed', cause: expect.any(TypeError) }]);
  });
}

test('the same setting object until it is set again', () => {
  const { host } = new FakeChart();
  const scales = logScale();
  host.set([scales]);
  const { scale } = host;
  host.set([scales, fakeModule('other')]);
  expect(host.scale).toBe(scale);
  scales.set({ logarithm });
  expect(host.scale).not.toBe(scale);
});

test('what the module does with its object later changes nothing', () => {
  const { host } = new FakeChart();
  const setting: { logarithm?: typeof logarithm } = { logarithm };
  host.set([fakeModule('scales', ({ setScale }) => setScale(setting))]);
  delete setting.logarithm;
  expect(host.scale.logarithm!.to(1)).toBe(0);
});

test('a logarithm that fails takes its module out, once, and throws nothing', () => {
  const chart = new FakeChart();
  const boom = new Error('boom');
  const fails = () => {
    throw boom;
  };
  chart.host.set([logScale({ ...logarithm, to: fails, from: fails })]);
  const own = chart.host.scale.logarithm!;
  expect([own.to(5), own.from(5), own.to(5)]).toEqual([NaN, NaN, NaN]);
  expect(chart.errors).toMatchObject([{ code: 'module-failed', module: 'scales', cause: boom }]);
  expect([chart.host.failed, chart.host.scale]).toEqual([['scales'], LINEAR]);
});

test('one that a drag still holds after its module has left: the chart hears that it has failed', () => {
  const chart = new FakeChart();
  chart.host.set([logScale({ ...logarithm, to: () => NaN })]);
  const own = chart.host.scale.logarithm!;
  chart.host.set([]);
  const { changes } = chart;
  expect(own.to(5)).toBeNaN();
  expect([chart.changes, chart.errors]).toEqual([changes + 1, []]);
  expect(log).toHaveBeenCalledOnce();
  log.mockClear();
});

test('the labels are copied, also next to a logarithm, and prices are the default', () => {
  const { host } = new FakeChart();
  const setting: ScaleSetting = { labels: percent };
  const scales = logScale();
  host.set([scales]);
  expect(host.scale.labels).toBeUndefined();
  scales.seen.chart!.setScale(setting);
  Object.assign(setting, { labels: undefined });
  expect(host.scale).toEqual({ labels: percent });
  scales.set({ logarithm, labels: 'percent' });
  expect([host.scale.labels?.name, host.scale.logarithm!.to(1)]).toEqual(['percent', 0]);
});

test('a wrong one says what it can be', () => {
  const chart = new FakeChart();
  chart.host.set([fakeModule('bad', ({ setScale }) => setScale({ labels: 'index' } as unknown as ScaleSetting))]);
  expect(chart.errors[0]!.cause).toEqual(
    new TypeError('setScale: "labels" must come from @candlespan/chart-types/scales'),
  );
});

test('the day is copied, also next to a logarithm', () => {
  const { host } = new FakeChart();
  const setting: ScaleSetting = { labels: percent, since: '2026-03-12' };
  const scales = logScale();
  host.set([scales]);
  scales.seen.chart!.setScale(setting);
  Object.assign(setting, { since: '2026-03-13' });
  expect(host.scale).toEqual({ labels: percent, since: '2026-03-12' });
  scales.set({ logarithm, since: '2026-03-16' });
  expect([host.scale.since, host.scale.labels]).toEqual(['2026-03-16', undefined]);
  scales.set({ labels: 'percent' });
  expect(host.scale.since).toBeUndefined();
});

test('a wrong day says what it can be', () => {
  const chart = new FakeChart();
  chart.host.set([fakeModule('bad', ({ setScale }) => setScale({ since: '12.03.2026' }))]);
  expect(chart.errors[0]!.cause).toEqual(new TypeError('setScale: "since" must be a day like "2026-03-12"'));
});
