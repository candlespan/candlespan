import { expect, test, vi } from 'vitest';
import { barReadout, Readouts } from '../../../src/chart/readout.ts';
import type { Readout } from '../../../src/types.ts';
import { FakeChart, fakeModule } from '../../helpers/fake-module.ts';

const readoutOf = (symbol: string, close = 1): Readout => ({
  symbol,
  interval: '1D',
  time: 'today',
  selected: false,
  direction: 'up',
  live: true,
  bar: { time: 0, open: 1, high: 1, low: 1, close },
  prices: { open: '1', high: '1', low: '1', close: String(close) },
  last: { price: close, text: String(close), time: 0 },
  notices: [],
  rows: [{ key: '1:SMA', pane: 0, label: 'SMA', values: [{ text: String(close), color: 'red' }] }],
});

test('the readout of a bar has a copy of the bar, its time in full, and the last price', () => {
  const bar = { time: 5, open: 1, high: 4, low: 0.5, close: 3 };
  const last = { time: 9, open: 3, high: 3, low: 2, close: 2 };
  const quote = {
    interval: '1D',
    selected: true,
    format: (price: number) => `$${price}`,
    time: (length: string) => `${length} time`,
  } as unknown as Parameters<typeof barReadout>[0];
  const readout = barReadout(quote, { symbol: 'A', bar, last, live: true });
  expect(readout).toEqual({
    symbol: 'A',
    interval: '1D',
    bar,
    time: 'full time',
    selected: true,
    direction: 'up',
    live: true,
    prices: { open: '$1', high: '$4', low: '$0.5', close: '$3' },
    last: { price: 2, text: '$2', time: 9 },
  });
  expect(readout.bar).not.toBe(bar);
});

test('nobody hears the same twice, and a listener that comes later gets the last one at once', () => {
  const readouts = new Readouts(() => undefined);
  expect(readouts.wanted).toBe(false);
  const first = vi.fn();
  const end = readouts.watch(first);
  expect(readouts.wanted).toBe(true);
  readouts.show(readoutOf('A'));
  readouts.show(readoutOf('A'));
  readouts.show(readoutOf('A', 2));
  const second = vi.fn();
  readouts.watch(second);
  readouts.show(null);
  expect(first.mock.calls).toEqual([[null], [readoutOf('A')], [readoutOf('A', 2)], [null]]);
  expect(second.mock.calls).toEqual([[readoutOf('A', 2)], [null]]);
  end();
  readouts.show(readoutOf('A'));
  expect(first).toHaveBeenCalledTimes(4);
  readouts.destroy();
  readouts.show(null);
  expect(second).toHaveBeenCalledTimes(3);
});

test('the page can set its listener later, and another one in its place hears only what is new', () => {
  let page: ((readout: Readout | null) => void) | undefined;
  const readouts = new Readouts(() => page);
  readouts.watch(() => {});
  readouts.show(readoutOf('A'));
  const [first, second] = [vi.fn(), vi.fn()];
  page = first;
  readouts.show(readoutOf('A'));
  expect(first.mock.calls).toEqual([[readoutOf('A')]]);
  page = second;
  readouts.show(readoutOf('A'));
  expect(second).not.toHaveBeenCalled();
  readouts.show(null);
  expect([first.mock.calls.length, second.mock.calls]).toEqual([1, [[null]]]);
});

test('the page hears at the start that there is nothing yet, once', () => {
  const page = vi.fn();
  const readouts = new Readouts(() => page);
  readouts.show(null);
  readouts.show(null);
  readouts.show(readoutOf('A'));
  expect(page.mock.calls).toEqual([[null], [readoutOf('A')]]);
});

test('once a listener has changed the symbol, the next one does not get the old one any more', () => {
  const readouts = new Readouts(() => undefined);
  readouts.watch((readout) => {
    if (readout?.symbol === 'A') {
      readouts.show(null);
    }
  });
  const seen: unknown[] = [];
  readouts.watch((readout) => seen.push(readout?.symbol));
  readouts.show(readoutOf('B'));
  readouts.show(readoutOf('A'));
  expect(seen).toEqual([undefined, 'B', undefined]);
});

test('a listener that throws does not stop the others', () => {
  const log = vi.spyOn(console, 'error').mockImplementation(() => {});
  const readouts = new Readouts(() => () => {
    throw new Error('page');
  });
  const seen = vi.fn();
  readouts.watch(seen);
  readouts.show(readoutOf('A'));
  expect(seen).toHaveBeenLastCalledWith(readoutOf('A'));
  expect(log).toHaveBeenCalledOnce();
});

test('prices that are not live any more say so at once', () => {
  const readouts = new Readouts(() => undefined);
  const seen: (boolean | undefined)[] = [];
  readouts.watch((readout) => seen.push(readout?.live));
  readouts.stop();
  readouts.show(readoutOf('A'));
  readouts.stop();
  readouts.stop();
  expect(seen).toEqual([undefined, true, false]);
});

test('a module that has left hears nothing any more, and one that throws is out', () => {
  const chart = new FakeChart();
  const [good, bad] = [fakeModule('good'), fakeModule('bad')];
  chart.host.set([good, bad]);
  const seen: unknown[] = [];
  good.charts[0]!.watchReadout((readout) => seen.push(readout?.symbol));
  bad.charts[0]!.watchReadout((readout) => {
    if (readout) {
      throw new Error('boom');
    }
  });
  chart.readouts.show(readoutOf('A'));
  expect(chart.host.failed).toEqual(['bad']);
  chart.host.set([]);
  chart.readouts.show(readoutOf('B'));
  expect(seen).toEqual([undefined, 'A']);
  expect(chart.readouts.wanted).toBe(false);
});
