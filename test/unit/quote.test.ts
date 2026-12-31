// The price above the chart: until when its change may be shown, and when the page is asked again.
import { afterEach, expect, test, vi } from 'vitest';
import { quote, type QuoteBase } from '../../src/quote.ts';
import type { Readout } from '../../src/types.ts';
import { domGlobals } from '../helpers/fake-dom.ts';
import { FakeChart } from '../helpers/fake-module.ts';

const NOW = Date.parse('2026-03-02T20:59:50Z');

afterEach(() => {
  vi.useRealTimers();
  vi.unstubAllGlobals();
});

/** The last price is 110. */
async function setup(base: QuoteBase) {
  vi.useFakeTimers();
  vi.setSystemTime(NOW);
  vi.stubGlobal('document', domGlobals().document);
  vi.stubGlobal(
    'ResizeObserver',
    class {
      observe() {}
      disconnect() {}
    },
  );
  const chart = new FakeChart();
  const since = vi.fn(async () => base);
  chart.host.set([quote({ since })]);
  chart.readouts.show({ symbol: 'AAPL', live: true, last: { price: 110, text: '110' } } as Readout);
  await vi.advanceTimersByTimeAsync(0);
  return { chart, since, text: () => chart.host.elements.top[0]!.textContent };
}

test('the change goes when its base ends, and the next question comes a minute after the one before', async () => {
  const { since, text } = await setup({ price: 100, day: '2026-02-27', until: NOW + 10_000 });
  expect(text()).toContain('10.00%');
  await vi.advanceTimersByTimeAsync(9_999);
  expect(text()).toContain('10.00%');
  await vi.advanceTimersByTimeAsync(1);
  expect(text()).toContain('110');
  expect(text()).not.toMatch(/%|since/);
  await vi.advanceTimersByTimeAsync(49_999);
  expect(since).toHaveBeenCalledTimes(1);
  await vi.advanceTimersByTimeAsync(1);
  expect(since).toHaveBeenCalledTimes(2);
});

test('a base that counts for longer is asked for at its end', async () => {
  const { since, text } = await setup({ price: 100, day: '2026-02-27', until: NOW + 90_000 });
  await vi.advanceTimersByTimeAsync(89_999);
  expect([since.mock.calls.length, text().includes('10.00%')]).toEqual([1, true]);
  await vi.advanceTimersByTimeAsync(1);
  expect(since).toHaveBeenCalledTimes(2);
});

test('a base that is over already is never shown', async () => {
  const { chart, text } = await setup({ price: 100, day: '2026-02-27', until: NOW });
  expect(text()).toContain('110');
  expect(text()).not.toMatch(/%|since/);
  expect(chart.errors).toEqual([]);
});

test.each(['2026-02-30', '2026-13-01', 'Dec 23', undefined])('%s is no day: no change, and an error', async (day) => {
  const { chart, text } = await setup({ price: 100, day: day! });
  expect(text()).toContain('110');
  expect(text()).not.toMatch(/%|since/);
  expect(String(chart.errors[0]!.cause ?? chart.errors[0])).toContain('a day such as "2026-12-23", not ' + day);
});

test('the last day of February is one', async () => {
  const { chart, text } = await setup({ price: 100, day: '2028-02-29' });
  expect(text()).toContain('since Feb 29');
  expect(chart.errors).toEqual([]);
});
