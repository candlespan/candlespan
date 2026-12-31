// What was saved, by this page or by another one: what of it is loaded, and what is kept.
import { describe, expect, test } from 'vitest';
import type { CompareLiveOptions } from '../../../src/compare/options.ts';
import { readSymbols, startingSymbols } from '../../../src/compare/stored-list.ts';
import { FakeDatafeed } from '../../helpers/fake-datafeed.ts';
import { symbolList } from '../../helpers/symbol-list.ts';

const [ONE, TWO] = ['#0891a8', '#a8456f'] as const;
const stocks = new FakeDatafeed();
const datafeeds = { stocks };
const list = (...symbols: string[]) => symbols.map((symbol) => ({ symbol }));

test('what is saved comes back the same, and nobody is told of it', () => {
  const first = symbolList({ datafeeds: { ...datafeeds, indexes: new FakeDatafeed() } });
  first.list.add('SPX', { datafeed: 'indexes', pane: 'own' });
  first.list.add('A', { datafeed: 'stocks', color: '#111111' });
  expect(first.store.now).toEqual(first.list.saved());
  const second = symbolList(
    { datafeeds: { ...datafeeds, indexes: new FakeDatafeed() } },
    JSON.parse(JSON.stringify(first.list.saved())),
  );
  expect(second.list.saved()).toEqual(first.list.saved());
  expect(second.list.items).toEqual(first.list.items);
  expect([second.reports, second.heard]).toEqual([[], []]);
});

test('without pane and color: a given color counts first, and all of it is stored with the next change', () => {
  const own = symbolList({}, [...list('A'), { symbol: 'B', color: ONE }, ...list('C')]);
  expect(own.colors()).toEqual([TWO, ONE, '#999900']);
  expect(own.store.now[0]).toEqual({ symbol: 'A', key: 'A~0' });
  own.list.remove(own.list.items[2]!);
  expect(own.store.now).toEqual([
    { symbol: 'A', key: 'A~0', pane: 'main', color: TWO },
    { symbol: 'B', key: 'B~1', pane: 'main', color: ONE },
  ]);
});

describe('what this page cannot load is kept as it was, and reported once', () => {
  test.each<[string, CompareLiveOptions, object, string]>([
    [
      'a datafeed that it does not know',
      { datafeeds },
      { symbol: 'SPX', datafeed: 'indexes' },
      '"SPX" is from the datafeed "indexes", and this page has none of that name',
    ],
    [
      'a datafeed, on a page that names none',
      {},
      { symbol: 'SPX', datafeed: 'indexes' },
      '"SPX" is from the datafeed "indexes", and this page has none of that name',
    ],
    [
      'no datafeed, on a page that names them',
      { datafeeds },
      { symbol: 'ABC' },
      '"ABC" has no datafeed, and this page names its datafeeds',
    ],
    ['a pane of a newer version', {}, { symbol: 'SPX', pane: 'left' }, '"SPX" has an unknown pane: "left"'],
  ])('%s', (_, options, entry, report) => {
    const saved = { ...entry, key: 'k', note: { x: 1 } };
    const own = symbolList(options, [saved]);
    expect(own.list.items).toMatchObject([{ key: 'k', canLoad: false }]);
    expect(own.list.saved()).toEqual([saved]);
    expect(own.reports).toEqual([report]);
    own.chart.feed = new FakeDatafeed();
    own.update({ max: 3 });
    own.bring([saved, { symbol: 'Z', datafeed: 'stocks' }] as never);
    expect(own.reports.filter((each) => each === report)).toHaveLength(1);
    expect(own.list.saved()[0]).toEqual(saved);
  });

  test('more than max: the first ones are loaded', () => {
    const own = symbolList({}, list(...'ABCDEFGHI'));
    expect(own.loaded()).toEqual([...'ABCDE']);
    expect(own.list.saved()[8]).toEqual({ symbol: 'I', key: 'I~8' });
    own.list.remove(own.list.items[0]!);
    expect(own.loaded()).toEqual([...'BCDEF']);
    expect(own.reports).toEqual(['4 of 9 saved symbols are not shown: at most 5']);
  });

  test('a color that cannot be painted: loaded, with one of ours', () => {
    const own = symbolList({}, [{ symbol: 'SPX', color: 'nope' }]);
    expect(own.list.items).toMatchObject([{ canLoad: true, color: ONE }]);
    expect(own.list.saved()).toMatchObject([{ color: ONE }]);
    own.update({ colors: ['#111111'] });
    expect(own.colors()).toEqual([ONE]);
    expect(own.reports).toEqual(['"SPX" has a color that cannot be painted: "nope"']);
  });

  test('the same symbol twice in one place: the later one is left out, and is gone with the next change', () => {
    const own = symbolList({}, [...list('A', 'B', 'A'), { symbol: 'A', pane: 'own' }, { symbol: 'B', pane: 'main' }]);
    expect(own.list.items.map(({ key }) => key)).toEqual(['A~0', 'B~1', 'A~3']);
    own.list.remove(own.list.items[1]!);
    expect(own.store.now.map(({ key }) => key)).toEqual(['A~0', 'A~3']);
  });
});

test('after one removal the rest is still there, and what was above max comes at its place', () => {
  const gone = { symbol: 'SPX', key: 'k', datafeed: 'gone', note: 'x' };
  const own = symbolList({ datafeeds }, [gone, ...[...'ABCDEF'].map((symbol) => ({ symbol, datafeed: 'stocks' }))]);
  const { key } = own.list.items[6]!;
  own.list.remove(own.list.items[1]!);
  expect(own.list.saved()[0]).toEqual(gone);
  expect([own.names(), own.loaded()]).toEqual([['SPX', ...'BCDEF'], [...'BCDEF']]);
  expect(own.list.items[5]!.key).toBe(key);
  expect(own.heard).toEqual([true]);
});

test('a name that arrives makes its entries available, which is no news, and one that goes leaves them', () => {
  const own = symbolList({ datafeeds }, [
    { symbol: 'SPX', datafeed: 'gone' },
    { symbol: 'A', datafeed: 'stocks' },
  ]);
  own.update({ datafeeds: { ...datafeeds, gone: new FakeDatafeed() } });
  expect([own.loaded(), own.heard]).toEqual([['SPX', 'A'], [false]]);
  expect(own.colors()).toEqual([TWO, ONE]);
  own.update({ datafeeds: { gone: new FakeDatafeed() } });
  expect([own.loaded(), own.heard]).toEqual([['SPX', 'A'], [false]]);
});

test('a change of one that is not available writes only what is given', () => {
  const own = symbolList({ datafeeds }, [
    { symbol: 'SPX', key: 'k', datafeed: 'gone', note: 'x' },
    { symbol: 'B', key: 'l', datafeed: 'stocks', pane: 'left' },
  ]);
  own.list.change(own.list.items[0]!, { color: '#111111' });
  expect(own.list.saved()[0]).toEqual({ symbol: 'SPX', key: 'k', datafeed: 'gone', note: 'x', color: '#111111' });
  // Its pane was all that was wrong with it.
  own.list.change(own.list.items[1]!, { pane: 'own' });
  expect(own.loaded()).toEqual(['B']);
});

test('a list from another tab: what is the same stays the same item with its color', () => {
  const own = symbolList({}, list('A', 'B'));
  const [, second] = own.list.items;
  own.bring([
    { symbol: 'C', key: 'c' },
    { symbol: 'B', key: 'B~1' },
  ]);
  expect(own.list.items[1]).toBe(second);
  expect(own.colors()).toEqual([ONE, TWO]);
  expect(own.heard).toEqual([true]);
});

test('a key that another symbol or another datafeed has now: nothing of the old one counts', () => {
  const own = symbolList({ datafeeds }, [
    { symbol: 'A', key: 'a', datafeed: 'stocks' },
    { symbol: 'B', key: 'b', datafeed: 'stocks' },
  ]);
  own.bring([
    { symbol: 'A', key: 'a', datafeed: 'gone' },
    { symbol: 'C', key: 'b', datafeed: 'stocks' },
  ]);
  expect(own.loaded()).toEqual(['C']);
  expect(own.colors()).toEqual([undefined, ONE]);
});

test('the page has fixed the list: a change throws, and the chart stays', () => {
  const own = symbolList({}, list('A'));
  own.store.set = () => {
    throw new Error('fixed');
  };
  expect(() => own.list.add('B')).toThrow('fixed');
  expect([own.names(), own.heard]).toEqual([['A'], []]);
});

test('what the setting takes: a list, without what has no symbol', () => {
  expect(readSymbols([{ symbol: 'A' }, null, { symbol: 5 }, 'B', { symbol: '' }, { symbol: 'A', key: 'own' }])).toEqual(
    [
      { symbol: 'A', key: 'A~0' },
      { symbol: 'A', key: 'own' },
    ],
  );
  for (const wrong of [null, {}, 5]) {
    expect(() => readSymbols(wrong)).toThrow('have to be a list');
  }
});

test('`initial`: copied once, and what is left out is told with its place', () => {
  const mine = [{ symbol: 'A' }, { note: 'x' }, { symbol: 'B', much: 5n }];
  const { symbols, flaws } = startingSymbols(mine);
  mine[0]!.symbol = 'X';
  expect(symbols).toEqual([{ symbol: 'A', key: 'A~0' }]);
  expect(flaws.map(({ message }) => message)).toEqual([
    'Entry 1 of "initial" is left out: It has no "symbol"',
    expect.stringMatching(/^Entry 2 of "initial" is left out: ./),
  ]);
  expect(startingSymbols(undefined)).toEqual({ symbols: [], flaws: [] });
  for (const wrong of [null, 5, {}]) {
    expect(startingSymbols(wrong).flaws).toEqual([new TypeError('"initial" has to be a list')]);
  }
});
