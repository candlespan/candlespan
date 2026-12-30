import { describe, expect, test } from 'vitest';
import { indexOf, membersOf, signsOf, type EventIndex, type Sign } from '../../../src/events/groups.ts';
import { placeIn } from '../../../src/events/periods.ts';
import type { ChartEvent } from '../../../src/events/types.ts';
import { dividend, news, trade } from '../../helpers/some-events.ts';

const DAY = 86_400_000;
const ORDER = ['trade', 'dividend', 'news', 'earnings'];
const bars = Array.from({ length: 1000 }, (_, i) => ({ time: i * DAY }));
const indexed = (events: readonly ChartEvent[]): EventIndex =>
  indexOf(events, ORDER, 'UTC', placeIn({ bars, interval: '1D', complete: true }, { timezone: 'UTC' }, null));

/** A pane of 800 by 400, with bar 0 at `left`. Price 100 is in the middle, and one is 10 px. */
const paneOf = (
  barWidth: number,
  left = 100,
  more: { y?: (price: number) => number; height?: number; legendHeight?: number } = {},
) => ({
  ...{
    from: Math.max(0, Math.floor(-left / barWidth)),
    to: Math.min(999, Math.ceil((800 - left) / barWidth)),
    width: 800,
    height: 400,
    legendHeight: 20,
  },
  ...{ x: (index: number) => left + index * barWidth, y: (price: number) => 200 - (price - 100) * 10, ...more },
});
const say = ({ x, y, counts, isAtPrice }: Sign) => `${counts.total} at ${x} ${isAtPrice ? `price ${y}` : 'row'}`;

describe('a trade alone at its bar', () => {
  test('stands at its price: a buy below it and a sell above', () => {
    const signs = signsOf(indexed([trade(0), trade(DAY, { side: 'sell' })]), paneOf(50));
    expect(signs.map(say)).toEqual(['1 at 100 price 182', '1 at 150 price 168']);
  });

  test.each<[string, Parameters<typeof paneOf>[2]]>([
    ['0 on a logarithm', { y: () => -Infinity }],
    ['no price at all', { y: () => NaN }],
    ['a price above the plot', { y: () => -5 }],
    ['a price under the legend', { y: () => 30 }],
    ['a price at the row', { y: () => 370 }],
  ])('goes to the row with %s, and is never moved to another price', (_, more) => {
    const [sign] = signsOf(indexed([trade(0)]), paneOf(50, 100, more));
    expect(sign).toMatchObject({ y: 378, isAtPrice: false, hasNoRoom: true });
  });

  test('uses the price on the basis of the bars, and stands in the row if nobody knows it', () => {
    expect(signsOf(indexed([trade(0, { price: 200, chartPrice: 100 })]), paneOf(50)).map(say)).toEqual([
      '1 at 100 price 207',
    ]);
    expect(signsOf(indexed([trade(0, { price: 100, chartPrice: null })]), paneOf(50)).map(say)).toEqual([
      '1 at 100 row',
    ]);
  });

  test('from between two bars never gets a price of the later one', () => {
    const index = indexOf(
      [trade(1.5 * DAY)],
      ORDER,
      'UTC',
      placeIn({ bars: [{ time: 0 }, { time: 3 * DAY }], interval: '1D', complete: true }, { timezone: 'UTC' }, null),
    );
    expect(signsOf(index, { ...paneOf(50), to: 1 }).map(say)).toEqual(['1 at 150 row']);
  });
});

describe('what a sign says about its events', () => {
  test('buys and sells of several bars are added, and each kind is named once', () => {
    const events = [trade(0), trade(1, { side: 'sell' }), trade(DAY), dividend(DAY), dividend(2 * DAY), news(2 * DAY)];
    const [sign, ...others] = signsOf(indexed(events), paneOf(5));
    expect(others).toEqual([]);
    expect(sign!.counts).toEqual({ total: 6, buys: 2, sells: 1, kinds: ['trade', 'dividend', 'news'] });
    expect(membersOf(sign!, indexed(events)).map(({ event }) => event.kind)).toEqual([
      'trade',
      'trade',
      'trade',
      'dividend',
      'dividend',
      'news',
    ]);
  });

  test('the list is by time, then by the order of the kinds, then by id, whatever order a source has', () => {
    const events = [
      news(DAY),
      news(0, { id: 'b' }),
      dividend(0),
      news(0, { id: 'a' }),
      trade(0),
      { symbolId: 'AAPL', id: 'open', kind: 'earnings', time: null, period: 'Q4' } as const,
    ];
    const index = indexed(events);
    expect(index.all.map(({ event }) => event.id)).toEqual(['trade-0', 'dividend-0', 'a', 'b', `news-${DAY}`, 'open']);
    expect(index.slots.map((slot) => slot.index)).toEqual([0, 1]);
    // A day begins at midnight in New York, so a trade of 04:00 UTC was the evening before.
    const newYork = indexOf(
      [dividend('1970-01-02'), trade(DAY + 4 * 3_600_000)],
      ORDER,
      'America/New_York',
      placeIn({ bars, interval: '1D', complete: true }, { timezone: 'America/New_York' }, null),
    );
    expect(newYork.all.map(({ event }) => event.kind)).toEqual(['trade', 'dividend']);
  });

  test('only a trade alone says that its price has no room', () => {
    const above = paneOf(50, 100, { y: () => -5 });
    const of = (events: readonly ChartEvent[]) =>
      signsOf(indexed(events), above).map(({ hasNoRoom, counts }) => [counts.total, hasNoRoom]);
    expect(of([trade(0)])).toEqual([[1, true]]);
    expect(of([trade(0), trade(1)])).toEqual([[2, false]]);
    expect(of([trade(0), news(0)])).toEqual([[2, false]]);
    expect(of([news(0)])).toEqual([[1, false]]);
  });
});

test('a buy and a sell at the same price in one bar go to the row, since a triangle would tell of one side only', () => {
  const [sign, ...others] = signsOf(indexed([trade(0), trade(1, { side: 'sell' })]), paneOf(50));
  expect(others).toEqual([]);
  expect(sign).toMatchObject({ isAtPrice: false, counts: { total: 2, buys: 1, sells: 1 } });
});

describe('at the edges of the plot', () => {
  test('a trade whose bar is just out of sight points at no price, and its sign stays within reach of a finger', () => {
    const at = (left: number) => signsOf(indexed([trade(0)]), { ...paneOf(50, left), from: 0, to: 0 }).map(say);
    expect([-1, 0, 800, 801].map(at)).toEqual([
      ['1 at 22 row'],
      ['1 at 22 price 182'],
      ['1 at 778 price 182'],
      ['1 at 778 row'],
    ]);
  });

  test('the first and the last bar in sight count, and those next to them do not', () => {
    const index = indexed([3, 4, 6, 7].map((day) => news(day * DAY)));
    expect(signsOf(index, { ...paneOf(50), from: 4, to: 6 }).map(say)).toEqual(['1 at 300 row', '1 at 400 row']);
  });

  test('a pane that is too small for one sign has none', () => {
    const index = indexed([news(0)]);
    const count = (more: object) => signsOf(index, { ...paneOf(50, 10), ...more }).length;
    expect([count({ width: 43 }), count({ width: 44 })]).toEqual([0, 1]);
    expect([count({ height: 63 }), count({ height: 64 })]).toEqual([0, 1]);
  });

  test('a price needs its whole sign between the legend and the row', () => {
    const isAtPrice = (y: number) => signsOf(indexed([trade(0)]), paneOf(50, 100, { y: () => y }))[0]!.isAtPrice;
    // A buy stands 7 px below its price, and has 22 px to each side.
    expect([34, 35, 327, 328].map(isAtPrice)).toEqual([false, true, true, false]);
  });
});
