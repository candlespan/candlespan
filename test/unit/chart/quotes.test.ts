import { expect, test, vi } from 'vitest';
import { quotesOf, type Quoted } from '../../../src/chart/quotes.ts';
import { settingsOf } from '../../../src/chart/settings.ts';
import type { ChartOptions } from '../../../src/types.ts';

const DAY = 86_400_000;
const bar = (day: number, close: number) => ({
  time: day * DAY,
  open: close,
  high: close,
  low: close,
  close,
  volume: 1,
});
const symbol = { id: 'A', name: 'Acme', tickSize: 0.01, timezone: 'UTC', intervals: ['1D' as const] };

/** Each letter is 10 px wide. */
const chart = (changes: Partial<Quoted> = {}, options: Partial<ChartOptions> = {}): Quoted => ({
  bars: [bar(1, 10), bar(2, 11.5)],
  symbol,
  options: settingsOf({ symbol: 'A', interval: '1D', datafeed: {} as never, ...options }),
  state: { kind: 'ready', live: true },
  language: {},
  now: () => 5,
  isRead: true,
  overlay: { font: '11px serif', measureText: (text: string) => ({ width: 10 * text.length }) as TextMetrics },
  plot: 400,
  ...changes,
});

test('the last bar, or the one under the crosshair, while the name has the newest price in any case', () => {
  const last = quotesOf(chart(), null);
  expect(last.name).toMatchObject({ name: 'Acme', interval: '1D', stale: '', price: { text: '11.50', time: 5 } });
  expect([last.quote.bar?.close, last.quote.selected]).toEqual([11.5, false]);
  const older = quotesOf(chart(), 0);
  expect(older.name).toEqual(last.name);
  expect(older).toMatchObject({
    quote: { selected: true },
    read: { selected: true, prices: { close: '10.00' }, last: { price: 11.5, text: '11.50' } },
  });
});

test('without bars there is no price, and before the symbol is known the name that the page has asked for', () => {
  const none = quotesOf(chart({ bars: [], symbol: null }), null);
  expect(none).toMatchObject({ name: { name: 'A', price: undefined }, read: null });
});

test('nothing is read out for nobody, and an old price says that it is one', () => {
  expect(quotesOf(chart({ isRead: false }), null).read).toBeNull();
  const old = quotesOf(chart({ state: { kind: 'ready', live: false } }), null);
  expect([old.name.stale, old.read!.live]).toEqual(['Not live', false]);
});

test('whether a text fits is measured in bold with every digit alike, and the font stays', () => {
  const measureText = vi.fn((text: string) => ({ width: 10 * text.length }) as TextMetrics);
  const overlay = { font: '11px serif', measureText };
  const { fits } = quotesOf(chart({ overlay, plot: 100 }), null).quote;
  measureText.mockClear().mockImplementation((text) => {
    expect(overlay.font).toBe('600 11px serif');
    return { width: 10 * text.length } as TextMetrics;
  });
  expect([fits('1.23'), fits('1234567890')]).toEqual([true, false]);
  expect(measureText.mock.calls).toEqual([['0.00'], ['0000000000']]);
  expect(overlay.font).toBe('11px serif');
});

test('the format of the page that throws is no text', () => {
  const fail = () => {
    throw new Error('no');
  };
  expect(() => quotesOf(chart({}, { priceAxis: { format: fail } } as never), null)).toThrow();
});
