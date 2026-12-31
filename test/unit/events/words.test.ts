import { expect, test } from 'vitest';
import { factsOf, noteOf, priceText, timeOf, titleOf, type Words } from '../../../src/events/words.ts';
import type { Place } from '../../../src/events/periods.ts';
import type { ChartEvent } from '../../../src/events/types.ts';
import { pl } from '../../../src/i18n/pl.ts';
import { translate } from '../../../src/text.ts';
import { dividend, news, trade } from '../../helpers/some-events.ts';

const words: Words = {
  text: (english, values) => translate({}, english, values),
  locale: 'en-US',
  timezone: 'America/New_York',
  tickSize: 0.01,
};
const polish: Words = { ...words, text: (english, values) => translate(pl, english, values), locale: 'pl' };
const plain = (text: string) => text.replace(/\s/g, ' ');

const split = { ...news('2026-03-20'), kind: 'split', before: 1, after: 2 } as unknown as ChartEvent;
const earnings = { ...news(0), kind: 'earnings', time: null, period: 'Q4 2026' } as unknown as ChartEvent;

test('a price has all of its digits, and at least those of the symbol', () => {
  expect([102.5, 102.505, 0.1 + 0.2, -37.63, 0].map((price) => priceText(price, words))).toEqual([
    '102.50',
    '102.505',
    '0.30',
    '-37.63',
    '0.00',
  ]);
  expect(priceText(51.25, { ...words, tickSize: 0.5 })).toBe('51.25');
});

test('a high price keeps its last digits too', () => {
  expect([65432.123456, 1234567.891, -65432.123456, 0.1 + 0.7, 1.5e-7].map((price) => priceText(price, words))).toEqual(
    ['65,432.123456', '1,234,567.891', '-65,432.123456', '0.80', '0.00000015'],
  );
  expect(titleOf(trade(0, { price: 65432.123456 }), words)).toBe('Bought 3 shares at 65,432.123456');
});

test('each kind says what has happened', () => {
  expect(titleOf(trade(0), words)).toBe('Bought 3 shares at 102.50');
  expect(titleOf(trade(0, { side: 'sell', quantity: { units: 1200.5, unit: 'EUR' } }), words)).toBe(
    'Sold 1,200.5 EUR at 102.50',
  );
  expect(titleOf(dividend(0), words)).toBe('Dividend of 0.60 USD');
  expect(titleOf(earnings, words)).toBe('Earnings for Q4 2026');
  expect(titleOf(split, words)).toBe('Split 2 for 1');
  expect(titleOf(news(0), words)).toBe('A headline');
  expect(plain(titleOf(trade(0, { side: 'sell', quantity: { units: 3, unit: 'akcje' } }), polish))).toBe(
    'Sprzedaż: 3 akcje po 102,50',
  );
});

test('the time is the one that was given, on the clock of the chart, and a day is a day on every clock', () => {
  const fill = trade('2026-03-16T14:05:07Z');
  expect(timeOf(fill, words)).toBe('Mar 16, 2026, 10:05:07 EDT');
  expect(timeOf(trade('2026-03-16T14:05Z'), { ...words, timezone: 'UTC' })).toBe('Mar 16, 2026, 14:05 UTC');
  expect(timeOf(dividend('2026-03-17'), words)).toBe('Mar 17, 2026');
  expect(timeOf(earnings, words)).toBe('Date pending');
});

test('what does not stand at its own time and price says why', () => {
  const note = (event: ChartEvent, place: Place | null, hasNoRoom = false) =>
    noteOf({ event, place, time: event.time as number }, words, 10, hasNoRoom);
  expect(note(trade(0), { index: 1, by: 'period' })).toBeNull();
  expect(note(trade(0), { index: 1, by: 'period' }, true)).toBe('No room at its price');
  expect(note(trade(0, { chartPrice: null }), { index: 1, by: 'period' })).toBe('Its price on this chart is not known');
  expect(note(trade(0), { index: 1, by: 'gap' })).toBe('Before this bar');
  expect(note(dividend('2026-03-17'), { index: 0, by: 'first' })).toBe('First loaded bar');
  expect(note(trade(0), 'later')).toBe('No bar yet');
  expect(note(trade(11), 'later')).toBe('No bar yet');
  // News of a weekend, and what is still to come.
  expect(note(news(9), 'later')).toBe('No bar yet');
  expect(note(news(11), 'later')).toBe('Upcoming');
});

test('the two prices of a trade have their names, and only if they differ', () => {
  expect(factsOf(trade(0), words)).toEqual([['Price paid', '102.50']]);
  expect(factsOf(trade(0, { chartPrice: 51.25 }), words)).toEqual([
    ['Price paid', '102.50'],
    ['Price on this chart', '51.25'],
  ]);
  expect(factsOf(split, words)).toEqual([
    ['Shares before', '1'],
    ['Shares after', '2'],
  ]);
  expect(factsOf(news(0), words)).toEqual([]);
});
