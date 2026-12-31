// The row above the chart must not wrap anew with each load, so the price keeps its place, but nobody may read the old one.
import { afterEach, expect, test, vi } from 'vitest';
import { quote } from '../../src/quote.ts';
import type { Readout } from '../../src/types.ts';
import { domGlobals } from '../helpers/fake-dom.ts';
import { FakeChart } from '../helpers/fake-module.ts';

afterEach(() => {
  vi.unstubAllGlobals();
});

const priceOf = (text: string) => ({ symbol: 'AAPL', live: true, last: { price: Number(text), text } }) as Readout;

function setup() {
  vi.stubGlobal('document', domGlobals().document);
  vi.stubGlobal(
    'ResizeObserver',
    class {
      observe() {}
      disconnect() {}
    },
  );
  const chart = new FakeChart();
  chart.host.set([quote()]);
  const box = chart.host.elements.top[0]!;
  return { chart, seen: () => [box.textContent.trim().replace(/\s+/g, ' '), box.style.visibility] };
}

test('without a price before there is nothing to hide', () => {
  const { chart, seen } = setup();
  chart.state.set({ ...chart.state.current, status: 'loading' });
  expect(seen()).toEqual(['', '']);
});

test('the old price is hidden from the moment that it goes until the next one', () => {
  const { chart, seen } = setup();
  chart.state.set({ ...chart.state.current, status: 'ready' });
  chart.readouts.show(priceOf('110'));
  expect(seen()).toEqual(['Last 110', '']);
  // In this order: the picture is emptied before the status changes.
  chart.readouts.show(null);
  expect(seen()).toEqual(['Last 110', 'hidden']);
  chart.state.set({ ...chart.state.current, status: 'loading' });
  expect(seen()).toEqual(['Last 110', 'hidden']);
  chart.readouts.show(priceOf('120'));
  expect(seen()).toEqual(['Last 120', '']);
});

test.each(['empty', 'failed'] as const)('%s: the old price goes, and its place too', (status) => {
  const { chart, seen } = setup();
  chart.readouts.show(priceOf('110'));
  chart.readouts.show(null);
  chart.state.set({ ...chart.state.current, status });
  expect(seen()).toEqual(['', '']);
});
