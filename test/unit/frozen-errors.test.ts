import { afterEach, beforeEach, expect, test, vi } from 'vitest';
import { FormatFailure } from '../../src/chart/price-format.ts';
import { ModuleFailure } from '../../src/host/attached-module.ts';
import { bar } from '../helpers/bars.ts';
import { FakeChart, fakeModule, fullModule, labels, row } from '../helpers/fake-module.ts';
import { flush, loaded, setup } from '../helpers/loader-setup.ts';

// A page can freeze Error.prototype against tampering. Then an assignment to `name` throws in every class that extends
// Error. Only this one property is made read-only here, because freezing cannot be taken back.
const setWritable = (writable: boolean) => Object.defineProperty(Error.prototype, 'name', { writable });

beforeEach(() => {
  vi.useFakeTimers();
  setWritable(false);
});
afterEach(() => {
  setWritable(true);
  vi.useRealTimers();
});

test('a failed load is shown and reported', async () => {
  const t = setup();
  t.feed.resolveSymbol = () => Promise.reject(new Error('Session expired'));
  t.loader.load('AAPL', '1m');
  await flush();
  expect(t.states).toEqual([{ kind: 'loading' }, { kind: 'failed', message: 'Session expired' }]);
  expect(t.errors.map(({ name, code }) => [name, code])).toEqual([['ChartError', 'datafeed']]);
});

test('an invalid live bar is reported and does not throw into the datafeed', async () => {
  const t = await loaded([bar(1)]);
  t.feed.emit({ ...bar(1), close: NaN });
  expect(t.errors.map(({ code }) => code)).toEqual(['invalid-data']);
});

test('a module that throws is taken out, and the others stay', () => {
  const chart = new FakeChart();
  const draw = () => {
    throw 'boom';
  };
  chart.host.set([fakeModule('bad', ({ main }) => void main.addLayer(row('bad', { draw }))), fullModule('b')]);
  chart.frame();
  expect(chart.host.failed).toEqual(['bad']);
  expect(labels(chart.host)).toEqual([['b'], ['b']]);
});

test('the other errors keep their names too', () => {
  expect(new FormatFailure('x', '1.00').name).toBe('FormatFailure');
  expect(new ModuleFailure({ name: 'a' } as never, 'x').name).toBe('ModuleFailure');
});
