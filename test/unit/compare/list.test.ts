// What the page and the trader do with the compared symbols.
import { describe, expect, test } from 'vitest';
import type { ComparedItem } from '../../../src/compare/options.ts';
import { FakeDatafeed } from '../../helpers/fake-datafeed.ts';
import { symbolList } from '../../helpers/symbol-list.ts';

const [ONE, TWO, THREE, FOUR, FIVE] = ['#0891a8', '#a8456f', '#999900', '#bb8877', '#8f5a3c'] as const;
const letters = (last: string) => [...'ABCDEFGHI'].slice(0, 'ABCDEFGHI'.indexOf(last) + 1);
const NOT_NAMED = 'The datafeed of the chart is not in "datafeeds"';

/** A page with two datafeeds, and the first one is that of the chart. */
function named(initial: readonly unknown[] = [], max?: number) {
  const [stocks, indexes] = [new FakeDatafeed(), new FakeDatafeed()];
  const own = symbolList({ max }, initial);
  own.chart.feed = stocks;
  own.update({ datafeeds: { stocks, indexes } });
  own.heard.length = own.reports.length = 0;
  return { ...own, stocks, indexes };
}

describe('colors', () => {
  test('five in their order, and the one that is free is given again', () => {
    const { list, colors } = symbolList();
    letters('E').forEach((symbol) => list.add(symbol));
    expect(colors()).toEqual([ONE, TWO, THREE, FOUR, FIVE]);
    list.remove(list.items[1]!);
    expect(list.add('F').color).toBe(TWO);
  });

  test('the sixth begins again', () => {
    const { list, colors } = symbolList({ max: 7 });
    letters('G').forEach((symbol) => list.add(symbol));
    expect(colors().slice(5)).toEqual([ONE, TWO]);
  });

  test('a color stays: another one goes, the pane changes, the page has other colors', () => {
    const { list, update, colors } = symbolList();
    letters('C').forEach((symbol) => list.add(symbol));
    list.remove(list.items[0]!);
    list.change(list.items[0]!, { pane: 'own' });
    update({ colors: ['#111111'] });
    expect(colors()).toEqual([TWO, THREE]);
    expect(list.add('D').color).toBe('#111111');
  });

  test('one that cannot be painted is passed over and reported once, and without any other the usual ones count', () => {
    const { list, update, reports } = symbolList({ colors: ['nope', '#111111'] });
    expect([list.add('A').color, list.add('B').color]).toEqual(['#111111', '#111111']);
    expect(reports).toEqual(['"colors" has one that cannot be painted: "nope"']);
    update({ colors: ['nope'] });
    expect(list.add('C').color).toBe(ONE);
  });
});

test('a page that adds one more when it hears of a color: both are there', () => {
  const own = symbolList({ colors: ['nope', '#111111'] });
  own.reports.push = (text) => {
    own.list.add('B');
    return Array.prototype.push.call(own.reports, text);
  };
  expect(own.list.add('A').symbol).toBe('A');
  expect([own.names(), own.reports.length]).toEqual([['A', 'B'], 1]);
});

describe('the same symbol', () => {
  test('is there once, and in a pane of its own a second time', () => {
    const { list, heard } = symbolList();
    const first = list.add('SPX');
    expect(list.add('SPX', { color: '#111111' })).toBe(first);
    expect(heard).toEqual([true]);
    const second = list.add('SPX', { pane: 'own' });
    expect(list.items).toEqual([first, second]);
    expect(second.color).not.toBe(first.color);
  });

  test('of two datafeeds is there twice', () => {
    const { list } = named();
    list.add('SPX', { datafeed: 'indexes' });
    list.add('SPX', { datafeed: 'stocks' });
    expect(list.items.map(({ datafeed }) => datafeed)).toEqual(['indexes', 'stocks']);
  });

  test('changed into the pane where it is already: the changed one goes', () => {
    const { list } = symbolList();
    const [main] = [list.add('SPX'), list.add('A'), list.add('SPX', { pane: 'own' })];
    list.change(list.items[2]!, { pane: 'main' });
    expect(list.items.map(({ key }) => key)).toEqual([main.key, list.items[1]!.key]);
    // Also when it is the earlier one.
    const own = list.add('SPX', { pane: 'own' });
    list.change(main, { pane: 'own' });
    expect(list.items.map(({ symbol, key }) => [symbol, key === own.key])).toEqual([
      ['A', false],
      ['SPX', true],
    ]);
  });
});

describe('the datafeed of a symbol that is added without one', () => {
  test('has the name of that of the chart, and none on a page with one datafeed', () => {
    expect(named().list.add('ABC')).toMatchObject({
      symbol: 'ABC',
      datafeed: 'stocks',
      pane: 'main',
      color: ONE,
      canLoad: true,
    });
    expect(symbolList().list.add('ABC')).not.toHaveProperty('datafeed');
    expect(symbolList({ datafeeds: {} }).list.add('ABC')).not.toHaveProperty('datafeed');
  });

  test('a new login in two calls: the name of before, and one report', () => {
    const { list, chart, reports, update, indexes } = named();
    chart.feed = new FakeDatafeed();
    expect([list.add('A').datafeed, list.add('B').datafeed]).toEqual(['stocks', 'stocks']);
    expect(reports).toEqual([NOT_NAMED]);
    update({ datafeeds: { stocks: chart.feed, indexes } });
    expect(list.add('C').datafeed).toBe('stocks');
    // The other way round.
    update({ datafeeds: { stocks: new FakeDatafeed(), indexes } });
    expect(list.add('D').datafeed).toBe('stocks');
    expect(reports).toEqual([NOT_NAMED, NOT_NAMED]);
  });

  test('the chart had another one in between, and then an unknown one', () => {
    const { list, chart, indexes } = named();
    chart.feed = indexes;
    list.show();
    chart.feed = new FakeDatafeed();
    expect(list.add('A').datafeed).toBe('indexes');
  });

  test('that of the chart never had a name, or its name is gone', () => {
    const { list, heard, reports, update } = symbolList({ datafeeds: { indexes: new FakeDatafeed() } });
    expect(() => list.add('ABC')).toThrow(new RangeError(NOT_NAMED));
    expect([list.items, heard, reports]).toEqual([[], [], []]);
    expect(list.add('ABC', { datafeed: 'indexes' }).canLoad).toBe(true);
    const page = named();
    page.chart.feed = new FakeDatafeed();
    page.update({ datafeeds: { indexes: page.indexes } });
    expect(() => page.list.add('ABC')).toThrow(new RangeError(NOT_NAMED));
    update({ datafeeds: undefined });
    expect(list.add('B')).not.toHaveProperty('datafeed');
  });
});

test('above max it throws and changes nothing, and after a removal there is room', () => {
  const { list, heard, update } = symbolList();
  letters('E').forEach((symbol) => list.add(symbol));
  heard.length = 0;
  expect(() => list.add('F')).toThrow(new RangeError('At most 5 symbols can be compared'));
  expect([list.items.length, heard]).toEqual([5, []]);
  // Less is for those that come.
  update({ max: 1 });
  expect([list.items.filter(({ canLoad: available }) => available).length, heard]).toEqual([5, []]);
  expect(() => list.add('F')).toThrow(new RangeError('At most 1 symbol can be compared'));
  update({ max: 5 });
  list.remove(list.items[0]!);
  expect(list.add('F').canLoad).toBe(true);
});

test('what is not available takes no room and no color', () => {
  const { list } = named([{ symbol: 'SPX', datafeed: 'gone', color: ONE }], 1);
  expect(list.add('A').color).toBe(ONE);
  list.remove(list.items[1]!);
  expect(list.add('B', { color: '#111111' }).color).toBe('#111111');
});

test('what does not fit throws and changes nothing', () => {
  const { list, heard } = named();
  const item = list.add('A');
  heard.length = 0;
  const add = (symbol: unknown, options?: object) => () => list.add(symbol as string, options);
  expect(add('')).toThrow(TypeError);
  expect(add(5)).toThrow(TypeError);
  expect(add('B', { pane: 'left' })).toThrow(new TypeError('compare: "pane" must be "main" or "own", got "left"'));
  expect(add('B', { color: 'nope' })).toThrow(new TypeError('compare: "color" must be a CSS color, got "nope"'));
  expect(add('B', { colour: '#111111' })).toThrow('"colour"');
  expect(add('B', null as never)).toThrow(TypeError);
  expect(add('B', { datafeed: 'indices' })).toThrow(new RangeError('No datafeed has the name "indices"'));
  expect(add('B', { datafeed: 'constructor' })).toThrow(new RangeError('No datafeed has the name "constructor"'));
  expect(() => list.change(item, { color: 'nope' })).toThrow(TypeError);
  expect(() => list.change(item, { datafeed: 'indexes' } as object)).toThrow('"datafeed"');
  expect([list.items, heard]).toEqual([[item], []]);
});

test('an old object still names its item, and what is missing or undefined stays', () => {
  const { list } = symbolList();
  const item = list.add('A');
  list.change(item, { color: '#111111' });
  list.change(item, { pane: 'own', color: undefined });
  expect(list.items).toEqual([{ ...item, color: '#111111', pane: 'own' }]);
  list.remove(item);
  expect(() => list.change(item, { pane: 'main' })).toThrow(new RangeError('"A" is not compared any more'));
});

test('what the store has by now counts, also before the chart was told of it', () => {
  const { list, store, names } = symbolList();
  const item = list.add('A');
  store.now = [{ symbol: 'B', key: 'b' }];
  expect(list.add('B').key).toBe('b');
  store.now = [{ symbol: 'C', key: item.key }];
  expect(() => list.change(item, { pane: 'own' })).toThrow(RangeError);
  store.now = [{ symbol: 'D', key: 'd' }];
  list.remove(item);
  expect(names()).toEqual(['D']);
});

test('an item of the layout before does nothing to the same symbol of another datafeed under its key', () => {
  const { list, bring } = named([{ symbol: 'A', key: 'k', datafeed: 'stocks' }]);
  const [old] = list.items;
  bring([{ symbol: 'A', key: 'k', datafeed: 'indexes' }]);
  list.remove(old!);
  expect(() => list.change(old!, { pane: 'own' })).toThrow(RangeError);
  expect(list.items).toMatchObject([{ datafeed: 'indexes', pane: 'main' }]);
});

test('one with a pane of a newer version does not stand in for the one in the main pane', () => {
  const { list } = symbolList({}, [{ symbol: 'A', key: 'k', pane: 'left' }]);
  expect(list.add('A')).toMatchObject({ pane: 'main', canLoad: true });
  expect(list.saved()).toMatchObject([{ key: 'k', pane: 'left' }, { pane: 'main' }]);
});

test('removed twice, and an item of another chart: nothing', () => {
  const { list, heard } = symbolList();
  const [item] = [list.add('A'), list.add('B')];
  heard.length = 0;
  list.remove(symbolList().list.add('A'));
  // From its place in a list, so another chart can have the same key.
  list.remove({ ...item, symbol: 'X' });
  expect(heard).toEqual([]);
  list.remove(item);
  list.remove(item);
  expect([list.items.map(({ symbol }) => symbol), heard]).toEqual([['B'], [true]]);
});

test('the items are frozen, and the list is another object after a change only, which is told once', () => {
  const { list, heard, update } = symbolList();
  const [item] = [list.add('A'), list.add('B')];
  expect([item, list.items].every(Object.isFrozen)).toBe(true);
  const before = list.items;
  list.change(item, { pane: 'main', color: item.color });
  update({ max: 7 });
  list.show();
  expect(list.items).toEqual(before);
  expect(heard).toEqual([true, true]);
  list.change(item, { pane: 'own' });
  expect(before.map(({ pane }) => pane)).toEqual(['main', 'main']);
  // The other one is the same object.
  expect(list.items[1]).toBe(before[1]);
  expect(heard).toEqual([true, true, true]);
});

test('a listener that takes out what is added: `add` still returns it', () => {
  const { list } = symbolList();
  const end = list.watch(() => list.items.forEach((item) => list.remove(item)));
  const item: ComparedItem = list.add('A');
  expect([item.symbol, item.canLoad, list.items]).toEqual(['A', true, []]);
  end();
  list.add('A');
  expect(list.items).toHaveLength(1);
});

test('why a symbol cannot be loaded', () => {
  const { list } = named();
  expect(list.flawOf('SPX', 'indexes')).toBeNull();
  expect(list.flawOf('SPX', 'x')).toBe('"SPX" is from the datafeed "x", and this page has none of that name');
  expect(list.flawOf('SPX', undefined)).toBe('"SPX" has no datafeed, and this page names its datafeeds');
  expect(symbolList().list.flawOf('SPX', undefined)).toBeNull();
});
