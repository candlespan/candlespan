import { expect, test } from 'vitest';
import { readPrice, typedPrice } from '../../../src/controls/price-text.ts';

test.each(['en', 'de', 'pl'])('a point and a comma are the same sign in "%s"', (locale) => {
  for (const text of ['48.5', '48,5', ' 48.5 ', '48.50']) {
    expect(readPrice(text, locale), text).toEqual({ price: 48.5 });
  }
  expect(readPrice('49.', locale)).toEqual({ price: 49 });
  expect(readPrice(',5', locale)).toEqual({ price: 0.5 });
});

test.each(['', ' ', '.', '-', 'abc', '1.2.3', '1,234.5', '1 234', '1e5', '0x10', '+5', 'Infinity', '9'.repeat(400)])(
  '"%s" is no number',
  (text) => {
    expect(readPrice(text, 'en')).toEqual({ reason: { text: 'Not a number' } });
  },
);

test('two readings are refused, not guessed', () => {
  const both = (one: string, other: string) => ({
    reason: { text: 'Can be read as {one} or {other}', values: { one, other } },
  });
  expect(readPrice('1,234', 'en')).toEqual(both('1.234', '1,234'));
  expect(readPrice('-12,345', 'en')).toEqual(both('-12.345', '-12,345'));
  expect(readPrice('1.234', 'de')).toEqual(both('1,234', '1.234'));
});

test('where only one reading is possible it is a price', () => {
  expect(readPrice('1.234', 'en')).toEqual({ price: 1.234 });
  expect(readPrice('1,2340', 'en')).toEqual({ price: 1.234 });
  expect(readPrice('1,234', 'pl')).toEqual({ price: 1.234 });
  // No thousand begins with a 0, and none has four digits in front of it.
  expect(readPrice('0,335', 'en')).toEqual({ price: 0.335 });
  expect(readPrice('1234,567', 'en')).toEqual({ price: 1234.567 });
});

test('a negative price, also with the minus sign that a language writes', () => {
  expect(readPrice('-37.63', 'en')).toEqual({ price: -37.63 });
  expect(readPrice('−37.63', 'en')).toEqual({ price: -37.63 });
  expect(Object.is((readPrice('-0', 'en') as { price: number }).price, 0)).toBe(true);
});

test('what the field starts with reads as the same price, in every language', () => {
  for (const locale of ['en', 'de', 'pl', 'fr', 'de-CH', 'ar-EG', 'hi', undefined]) {
    for (const [price, decimals] of [
      [1234.5, 2],
      [0.3335, 4],
      [1.234, 3],
      [12.345, 3],
      [1234567.125, 3],
      [-37.63, 2],
      [48, 0],
    ] as const) {
      const text = typedPrice(price, decimals, locale);
      expect(readPrice(text, locale), `${locale} ${text}`).toEqual({ price });
    }
  }
  expect(typedPrice(1234.5, 2, 'de')).toBe('1234,50');
});

test('the wide signs of a Japanese keyboard are read as their usual ones', () => {
  for (const [text, price] of [
    ['１２３', 123],
    ['１２３．５', 123.5],
    ['１２３，５', 123.5],
    ['－５', -5],
    ['　1２.５ ', 12.5],
  ] as const) {
    expect(readPrice(text, 'ja'), text).toEqual({ price });
  }
  expect(readPrice('１，２３４', 'ja')).toEqual({
    reason: { text: 'Can be read as {one} or {other}', values: { one: '1.234', other: '1,234' } },
  });
});

test.each(['½', '5½', '5²', '①', '⒈', '𝟏𝟐', '１ｅ５', '＋５', '５％', '１２３。５', '5−', '−−5'])(
  '"%s" stays no number, though Unicode knows one that is like it',
  (text) => {
    expect(readPrice(text, 'ja')).toEqual({ reason: { text: 'Not a number' } });
  },
);
