import { expect, test } from 'vitest';
import { byLength, checkDenied, inWords, readFavorites } from '../../../src/menus/intervals.ts';
import { intervalMenu } from '../../../src/menus/interval-menu.ts';
import type { Interval } from '../../../src/types.ts';
import { savingChart } from '../../helpers/saving-chart.ts';

test('by length, each one once, and what a datafeed has besides intervals is left out', () => {
  expect(byLength(['1D', '90m', '1M', '1h', '1W', '30s', '1h', '60', '', null, ['1m'], '1m'])).toEqual([
    '30s',
    '1m',
    '1h',
    '90m',
    '1D',
    '1W',
    '1M',
  ]);
});

test('in words, in the language of the chart, and 1m is not 1M', () => {
  const all = ['10s', '1m', '4h', '1D', '2W', '1M'] as const;
  expect(all.map((each) => inWords(each))).toEqual([
    '10 seconds',
    '1 minute',
    '4 hours',
    '1 day',
    '2 weeks',
    '1 month',
  ]);
  expect(all.map((each) => inWords(each, 'pl'))).toEqual([
    '10 sekund',
    '1 minuta',
    '4 godziny',
    '1 dzień',
    '2 tygodnie',
    '1 miesiąc',
  ]);
});

test('a wrong option throws, and says which one', () => {
  expect(() => intervalMenu({ favorites: ['1h', '1x' as Interval] })).toThrow(
    new RangeError('intervalMenu: "favorites" has "1x", which is no interval such as "1h" or "1D"'),
  );
  expect(() => intervalMenu({ available: '1h' as never })).toThrow(
    new TypeError('intervalMenu: "available" must be a list of intervals'),
  );
  expect(() => intervalMenu({ available: null as never })).toThrow('"available" must be a list of intervals');
  expect(() => intervalMenu({ place: 'left' as never })).toThrow('intervalMenu: "place" must be');
  expect(() => intervalMenu({ controls: 1 as never })).toThrow(
    new TypeError('intervalMenu: "controls" must be a boolean, got number'),
  );
});

test('"denied" needs intervals and a reason for each, and one that is undefined is not denied', () => {
  expect(() => intervalMenu({ denied: ['1s'] as never })).toThrow(
    new RangeError('intervalMenu: "denied" has "0", which is no interval such as "1h" or "1D"'),
  );
  expect(() => intervalMenu({ denied: 'all' as never })).toThrow(
    new TypeError('intervalMenu: "denied" must be an object with a reason for each interval'),
  );
  expect(() => intervalMenu({ denied: { '1sec': 'No' } as never })).toThrow(
    new RangeError('intervalMenu: "denied" has "1sec", which is no interval such as "1h" or "1D"'),
  );
  expect(() => intervalMenu({ denied: { '1s': '' } })).toThrow(
    new TypeError('intervalMenu: "denied" needs a reason for "1s"'),
  );
  expect(() => intervalMenu({ denied: { '1s': true as never } })).toThrow('"denied" needs a reason for "1s"');
  expect(() => intervalMenu({ onDenied: 'help' as never })).toThrow(
    new TypeError('intervalMenu: "onDenied" must be a function, got string'),
  );
  expect([...checkDenied({ '1s': 'No', '5s': undefined })]).toEqual([['1s', 'No']]);
});

test('stored favorites: what this version does not know is not shown and stays stored', () => {
  expect(() => readFavorites('1h')).toThrow(TypeError);
  const stored = [{ key: '1h', color: 'red' }, { key: '1Q' }, { key: '1D' }];
  const chart = savingChart({ modules: [intervalMenu()], saved: { person: { intervalMenu: { favorites: stored } } } });
  const { store } = chart.settings('intervalMenu');
  expect(store.current.now.favorites).toEqual([stored[0], stored[2]]);
  chart.settings('intervalMenu').set({ favorites: [stored[0], { key: '4h' }] });
  expect(chart.saved.person).toEqual({ intervalMenu: { favorites: [stored[0], { key: '1Q' }, { key: '4h' }] } });
  chart.settings('intervalMenu').set({ favorites: undefined });
  expect([chart.saved, store.current.from.favorites]).toEqual([{}, 'page']);
  expect(chart.errors).toEqual([]);
});
