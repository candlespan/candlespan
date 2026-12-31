import { expect, test, vi } from 'vitest';
import { view, type ViewApi } from '../../../src/view.ts';
import { FakeChart } from '../../helpers/fake-module.ts';

const kept = () => {
  const chart = new FakeChart();
  chart.host.set([view()]);
  return { chart, api: chart.host.apis.view as ViewApi };
};

test('the parts that a page keeps do nothing once the module has left', async () => {
  const { chart, api } = kept();
  const { times, prices, bars } = api;
  chart.host.set([]);
  const listener = vi.fn();
  for (const part of [times, prices, bars]) {
    expect(part.watch(listener)).toBeTypeOf('function');
    expect(part.now).toBeNull();
  }
  expect(listener).not.toHaveBeenCalled();
  expect(() => prices.set({ low: 2, high: 1 })).not.toThrow();
  expect(await times.set({ from: 'yesterday' })).toBe(false);
  expect([chart.shown, chart.errors]).toEqual([[], []]);
});

test('as long as it is there a wrong value throws at once', () => {
  const { api } = kept();
  expect(() => api.prices.set({ low: 2, high: 1 })).toThrow(RangeError);
  expect(() => api.times.set({ from: 'yesterday' })).toThrow(TypeError);
});

test('a chart that is destroyed while its symbol loads: the wait ends, and a later call does not wait', async () => {
  const { chart, api } = kept();
  chart.state.set({ ...chart.state.current, status: 'loading', info: null });
  const { times } = api;
  const waiting = times.set({ from: '2026-01-01' });
  chart.host.destroy();
  expect([await waiting, await times.set({ from: '2026-01-01' })]).toEqual([false, false]);
});
