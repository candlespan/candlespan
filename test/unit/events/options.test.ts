import { expect, test } from 'vitest';
import { readOptions, type AnyOptions } from '../../../src/events/options.ts';
import { readEvent, readEvents } from '../../../src/events/read.ts';
import type { ChartEvent } from '../../../src/events/types.ts';
import { dividend, news, trade } from '../../helpers/some-events.ts';

test('what is missing stays, undefined is the default, and the kinds of the start come back', () => {
  const first = readOptions({}, { available: ['trade', 'rating'], hidden: ['trade'], source: [trade(0)] });
  expect(first.options).toMatchObject({ available: ['trade', 'rating'], hidden: ['trade'], controls: true, looks: {} });
  const fewer = readOptions(first.given, { available: ['rating'], hidden: undefined }, first.options.available);
  expect(fewer.options).toMatchObject({ available: ['rating'], hidden: [], source: [trade(0)] });
  // The list is not read again for another option.
  expect(fewer.options.source).toBe(first.options.source);
  expect(readOptions(fewer.given, { available: undefined }, first.options.available).options.available).toEqual([
    'trade',
    'rating',
  ]);
  expect(readOptions({}, {}).options.available).toEqual(['trade', 'dividend', 'earnings', 'split', 'news']);
});

test.each<[unknown, string]>([
  [{ sources: [] }, 'events: unknown option "sources"'],
  [{ available: ['news', 'news'] }, 'events: "available" has a kind twice'],
  [{ hidden: [''] }, 'events: "hidden" must be a list of kinds'],
  [{ controls: 1 }, 'events: "controls" must be true or false'],
  [{ onPress: {} }, 'events: "onPress" must be a function'],
  [{ source: {} }, 'events: "source" must be a list of events, or an object with "getEvents"'],
  [{ source: { getEvents() {}, watch: [] } }, 'events: "source.watch" must be a function'],
  [{ looks: { news: { mark: 'NN' } } }, 'events: "looks.news.mark" must be one letter'],
  [{ looks: { news: { colour: 'red' } } }, 'events: "looks.news" has no "colour"'],
  [
    { source: [trade(0), { ...trade(1), id: 'trade-0' }] },
    'events: "source"[1]: there is another one with the id "trade-0"',
  ],
])('%j throws', (options, reason) => expect(() => readOptions({}, options as AnyOptions)).toThrow(reason));

test('one id can be there for two symbols', () => {
  expect(readEvents([trade(0), trade(0, { symbolId: 'MSFT' })], {}, 'it')).toHaveLength(2);
});

const without = (event: ChartEvent, name: string) =>
  Object.fromEntries(Object.entries(event).filter(([key]) => key !== name));

test.each<[string, unknown, string]>([
  ['no event', null, 'expected an event'],
  ['an empty id', trade(0, { id: ' ' }), '"id" must be a text'],
  ['no symbol', without(trade(0), 'symbolId'), '"symbolId" must be a text'],
  ['half a millisecond', trade(0.5), 'whole Unix milliseconds'],
  ['a trade on a day', { ...trade(0), time: '2026-03-17' }, 'whole Unix milliseconds'],
  ['a trade of nothing', trade(0, { quantity: { units: 0, unit: 'shares' } }), '"units" above 0'],
  ['a trade without a price', trade(0, { price: NaN }), '"price" must be a number'],
  ['a third side', { ...trade(0), side: 'short' }, '"side" must be "buy" or "sell"'],
  ['a chart price that is none', trade(0, { chartPrice: Infinity }), '"chartPrice" must be a number or null'],
  ['a day that no calendar has', dividend('2026-02-30'), 'or a day such as'],
  ['a dividend without a date', { ...dividend(0), time: null }, 'or a day such as'],
  ['a dividend in no currency', dividend(0, { currency: '' }), '"currency" must be a text'],
  ['a split into nothing', { ...news(0), kind: 'split', before: 1, after: 0 }, 'must be above 0'],
  ['news without a headline', news(0, { title: '' }), '"title" must be a text'],
])('%s cannot be shown', (_, event, reason) => expect(() => readEvent(event, {})).toThrow(reason));

test('earnings can have no date, and a source answers for one symbol and its kinds only', () => {
  const earnings = { ...news(0), kind: 'earnings', period: 'Q4', time: null };
  expect(readEvent(earnings, {}).time).toBeNull();
  expect(() => readEvent(trade(0), { symbolId: 'MSFT' })).toThrow('it is about "AAPL", and "MSFT" was asked for');
  expect(() => readEvent(trade(0), { available: ['news'] })).toThrow('its kind "trade" is not in "available"');
});

test('what the page changes later in its list changes nothing here', () => {
  const [own] = [{ ...trade(0), quantity: { units: 3, unit: 'shares' } }];
  const [read] = readEvents([own], {}, 'it');
  own.quantity.units = 4;
  expect(read).toEqual(trade(0));
  expect(Object.isFrozen(read)).toBe(true);
});

test('a look comes through with all that it has, and a kind without one keeps the usual', () => {
  const color = () => 'red';
  const looks = {
    rating: { label: 'Rating', mark: '★', color, text: () => 'Buy' },
    trade: { mark: '💰', color: '#123456' },
    news: undefined,
  };
  expect(readOptions({}, { looks }).options.looks).toEqual({
    ...looks,
    trade: { mark: '💰', color: '#123456', label: undefined, text: undefined },
  });
});

test.each<[unknown, string]>([
  ['red', '"looks" must be an object'],
  [{ news: 'N' }, '"looks.news" must be an object'],
  [{ news: null }, '"looks.news" must be an object'],
  [{ news: { label: ' ' } }, '"looks.news.label" must be a text'],
  [{ news: { label: 7 } }, '"looks.news.label" must be a text'],
  [{ news: { mark: ' ' } }, '"looks.news.mark" must be one letter'],
  [{ news: { mark: '' } }, '"looks.news.mark" must be one letter'],
  [{ news: { mark: 7 } }, '"looks.news.mark" must be one letter'],
  [{ news: { color: 7 } }, '"looks.news.color" must be a color or a function'],
  [{ news: { text: 'News' } }, '"looks.news.text" must be a function'],
])('the look %j throws', (looks, reason) =>
  expect(() => readOptions({}, { looks } as AnyOptions)).toThrow(`events: ${reason}`),
);

test('what a broker gives to be called is kept as it is', () => {
  const given = {
    onPress: () => {},
    popup: () => null,
    source: { getEvents: () => [], watch: () => () => {} },
  } as unknown as AnyOptions;
  const { options } = readOptions({}, given);
  expect([options.onPress, options.popup, options.source]).toEqual([given.onPress, given.popup, given.source]);
  expect(() => readOptions({}, { popup: 'big' } as unknown as AnyOptions)).toThrow(
    'events: "popup" must be a function',
  );
  expect(() => readOptions({}, { hidden: ['news', '  '] })).toThrow('events: "hidden" must be a list of kinds');
  expect(() => readOptions({}, { hidden: 'news' } as unknown as AnyOptions)).toThrow(
    'events: "hidden" must be a list of kinds',
  );
});
