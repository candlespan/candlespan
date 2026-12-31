import { expect, test, vi } from 'vitest';
import { barTime, quoteText, type Quote } from '../../../src/chart/legend.ts';

const bar = { time: 0, open: 9, high: 12, low: 8, close: 10 };
const all = { symbol: true, time: true, prices: true, modules: true, background: 0 };
const quote: Quote = {
  name: 'ACME',
  interval: '1m',
  bar,
  selected: false,
  language: {},
  format: String,
  time: (length) => (length === 'full' ? 'Dec 24, 2026, 14:30 UTC' : 'Dec 24, 14:30'),
  fits: () => true,
};
const words = 'Open\u00a09  High\u00a012  Low\u00a08  Close\u00a010';
const values = ['9', '12', '8', '10'];
const letters = 'O\u00a09  H\u00a012  L\u00a08  C\u00a010';

test('writes the interval as the page has translated it', () => {
  expect(quoteText({ ...quote, language: { texts: { '1m': 'M1' } } }, all)).toMatchObject({
    about: 'ACME · M1 · Latest · Dec 24, 2026, 14:30 UTC',
    symbol: 'ACME · M1',
  });
});

test('says which bar the prices are of, when it was, and where it went', () => {
  expect(quoteText(quote, all)).toEqual({
    about: 'ACME · 1m · Latest · Dec 24, 2026, 14:30 UTC',
    direction: 'up',
    prices: words,
    values,
    symbol: 'ACME · 1m',
  });
  expect(quoteText({ ...quote, selected: true, bar: { ...bar, close: 8 } }, all)).toMatchObject({
    about: 'ACME · 1m · Selected · Dec 24, 2026, 14:30 UTC',
    direction: 'down',
  });
  expect(quoteText({ ...quote, bar: { ...bar, close: 9 } }, all).direction).toBe('flat');
});

test('has only the parts that are on, and without a bar only the symbol', () => {
  expect(quoteText(quote, { ...all, time: false })).toEqual({
    about: 'ACME · 1m',
    direction: null,
    prices: words,
    values,
    symbol: 'ACME · 1m',
  });
  expect(quoteText(quote, { ...all, symbol: false }).about).toBe('Latest · Dec 24, 2026, 14:30 UTC');
  expect(quoteText(quote, { ...all, prices: false }).prices).toBe('');
  expect(quoteText({ ...quote, bar: undefined }, all)).toEqual({
    about: 'ACME · 1m',
    direction: null,
    prices: '',
    symbol: 'ACME · 1m',
  });
  expect(quoteText(quote, false)).toEqual({ about: '', direction: null, prices: '' });
});

test('a narrow chart has a shorter time, then none, and letters instead of words', () => {
  const within = (most: number) => quoteText({ ...quote, fits: (text) => text.length <= most }, all);
  expect(within(47)).toMatchObject({ about: 'ACME · 1m · Latest · Dec 24, 2026, 14:30 UTC', prices: words });
  // The sign needs room too.
  expect(within(45)).toMatchObject({ about: 'ACME · 1m · Latest · Dec 24, 14:30', prices: words });
  expect(within(31)).toMatchObject({ about: 'ACME · 1m', direction: 'up', prices: letters });
  expect(within(5)).toMatchObject({ about: 'ACME · 1m', prices: letters });
});

test('the words are those of the language, and stay with their price', () => {
  const language = { texts: { Latest: 'Ostatnia', 'Close {price}': 'Na koniec {price}' } };
  const shown = quoteText({ ...quote, language, format: (price) => `${price} zł` }, all);
  expect(shown.about).toContain(' · Ostatnia · ');
  expect(shown.prices).toBe(
    'Open\u00a09\u00a0zł  High\u00a012\u00a0zł  Low\u00a08\u00a0zł  Na\u00a0koniec\u00a010\u00a0zł',
  );
});

test('a control character or a line break in a name does not move the prices to another line', () => {
  const shown = (name: string) => quoteText({ ...quote, name }, { ...all, time: false }).about;
  expect(shown('ACME\r\nCorp')).toBe('ACME  Corp · 1m');
  for (const each of ['\t', '\u0085', '\u2028', '\u2029']) {
    expect(shown(`ACME${each}Corp`)).toBe('ACME Corp · 1m');
  }
  expect(shown('X\u2028\u05d1')).toBe('\u2068X \u05d1\u2069 · 1m');
});

test('the time of a bar is that of the crosshair, with its zone unless the page writes it', () => {
  vi.useFakeTimers({ now: Date.UTC(2027, 0, 5) });
  const at = Date.UTC(2026, 11, 24, 14, 30);
  const own = barTime(at, { interval: '1h', timeAxis: { format: undefined } }, 'America/New_York', 'en-US');
  expect([own('full'), own('short')]).toEqual(['Dec 24, 2026, 09:30 EST', 'Dec 24, 09:30']);
  expect(barTime(at, { interval: '1D', timeAxis: false }, 'America/New_York', 'en-US')('full')).toBe('Dec 24, 2026');
  const format = (time: number, kind: string) => `${kind} ${time}`;
  expect(barTime(at, { interval: '1h', timeAxis: { format } }, 'UTC', 'en-US')('full')).toBe(`crosshair ${at}`);
  vi.useRealTimers();
});
