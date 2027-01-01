import { expect, test } from 'vitest';
import { delayedText } from '../../../src/data/delayed.ts';
import { pl } from '../../../src/i18n/pl.ts';
import type { SymbolInfo } from '../../../src/types.ts';

test.each<[SymbolInfo['delayed'], string]>([
  [undefined, ''],
  [900_000, 'Delayed by 15 min'],
  [10_000, 'Delayed by 10 sec'],
  [1, 'Delayed by 1 sec'],
  // Never less than it is.
  [901_000, 'Delayed by 16 min'],
  [60_000, 'Delayed by 1 min'],
  [true, 'Delayed prices'],
  ['end-of-day', 'End-of-day prices'],
])('what a trader reads for %s', (delayed, text) => {
  expect(delayedText({ delayed }, { locale: 'en-US' })).toBe(text);
});

test('without a symbol there is nothing to say', () => {
  expect(delayedText(null, { locale: 'en-US' })).toBe('');
});

test('in the language of the chart, with its unit', () => {
  expect(delayedText({ delayed: 900_000 }, pl)).toBe('Opóźnienie 15 min');
  expect(delayedText({ delayed: 'end-of-day' }, pl)).toBe('Ceny na koniec dnia');
});
