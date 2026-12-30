import { expect, test } from 'vitest';
import { matching } from '../../src/controls/menu-search.ts';

const items = [
  { key: 'mine', label: 'Mine' },
  { key: 'sma', label: 'SMA', note: 'Prosta średnia krocząca', heading: 'Średnie', line: true },
  { key: 'ema', label: 'EMA', note: 'Wykładnicza średnia krocząca' },
  { key: 'atr', label: 'ATR', note: 'Średni zakres', heading: 'Zmienność', line: true },
  { key: '', label: 'Default', line: true },
];
const keys = (words: string) => matching(items, words).map(({ key }) => key);

test('finds words in the label, the note and the heading, in any case and without the marks of a language', () => {
  expect(matching(items, '  ')).toBe(items);
  expect(keys('ema')).toEqual(['ema']);
  expect(keys('SREDNIA wykl')).toEqual(['ema']);
  expect(keys('zmiennosc')).toEqual(['atr']);
  expect(keys('srednie')).toEqual(['sma', 'ema']);
  expect(keys('default')).toEqual(['']);
  expect(keys('macd')).toEqual([]);
  // Of a Turkish keyboard, and of one without the letter.
  expect(matching([{ key: 'width', label: 'Çizgi kalınlığı' }], 'KALINLIGI')).toHaveLength(1);
});

test('the heading moves to the first item that is left, and there is no line at the top', () => {
  expect(matching(items, 'wykladnicza')).toEqual([{ ...items[2], heading: 'Średnie', line: false }]);
  expect(matching(items, 'sredni').map(({ heading, line }) => [heading, line])).toEqual([
    ['Średnie', false],
    [undefined, undefined],
    ['Zmienność', true],
  ]);
});

test('hidden words are found too', () => {
  const [hidden, plain] = [
    { key: 'adx', label: 'ADX', words: 'DMI ruch kierunkowy' },
    { key: 'obv', label: 'OBV' },
  ];
  expect(matching([hidden, plain], 'dmi kier')).toEqual([hidden]);
});

test('the one with just this label comes first, and the headings stay right', () => {
  const list = [
    { key: 'st', label: 'Supertrend', note: 'With the ATR', heading: 'Trend', line: true },
    { key: 'ce', label: 'Exit', words: 'ATR stop' },
    { key: 'kc', label: 'KC', note: 'Over an ATR', heading: 'Volatility', line: true },
    { key: 'atr', label: 'ATR' },
    { key: 'hv', label: 'HV', words: 'atr' },
  ];
  expect(matching(list, 'Atr').map(({ key, heading, line }) => [key, heading, line])).toEqual([
    ['atr', 'Volatility', false],
    ['st', 'Trend', true],
    ['ce', undefined, undefined],
    ['kc', 'Volatility', true],
    ['hv', undefined, undefined],
  ]);
  expect(matching(list.slice(2), 'atr').map(({ key, heading }) => [key, heading])).toEqual([
    ['atr', 'Volatility'],
    ['kc', undefined],
    ['hv', undefined],
  ]);
});
