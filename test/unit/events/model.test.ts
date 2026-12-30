import { expect, test } from 'vitest';
import { EventModel } from '../../../src/events/model.ts';
import { bar } from '../../helpers/bars.ts';
import { news, trade } from '../../helpers/some-events.ts';

const DAY = 86_400_000;
const symbol = { id: 'AAPL', name: 'AAPL', tickSize: 0.01, timezone: 'UTC', intervals: ['1D' as const] };
const dataOf = (count: number) => ({
  bars: Array.from({ length: count }, (_, i) => bar(i * DAY)),
  symbol,
  interval: '1D' as const,
  complete: true,
});

test('a new price costs nothing, and a new bar places again what had none', () => {
  let reads = 0;
  // Counts how often somebody looks at one of them.
  const watched = Array.from(
    { length: 10_000 },
    (_, i) => new Proxy(trade(2 * DAY, { id: `${i}` }), { get: (event, key) => (reads++, Reflect.get(event, key)) }),
  );
  const model = new EventModel();
  model.setKinds(['trade', 'news'], []);
  model.setEvents([...watched, news(3 * DAY)]);
  model.setBars(dataOf(3));
  const { index } = model;
  expect(index.slots).toMatchObject([{ index: 2, price: 102.5, counts: { priced: { total: 10_000 } } }]);
  expect(index.all.at(-1)).toMatchObject({ place: 'later' });
  reads = 0;
  for (let i = 0; i < 100; i++) {
    model.setBars(dataOf(3));
    expect(model.index).toBe(index);
  }
  expect(reads).toBe(0);
  model.setBars(dataOf(4));
  expect(model.index.slots.map((slot) => slot.index)).toEqual([2, 3]);
});

test('only its own symbol and the kinds that are shown, and only another content is another revision', () => {
  const model = new EventModel();
  const list = [
    trade(0),
    trade(0, { id: 'other', symbolId: 'MSFT' }),
    news(DAY),
    news(DAY, { id: 'unknown', kind: 'rating' as 'news' }),
  ];
  model.setKinds(['trade', 'news'], []);
  model.setEvents(list);
  model.setBars(dataOf(3));
  const { revision } = model;
  expect(model.index.all.map(({ event }) => event.id)).toEqual(['trade-0', `news-${DAY}`]);
  model.setEvents(list);
  model.setBars(dataOf(5));
  expect(model.revision).toBe(revision);
  model.setKinds(['trade', 'news'], ['trade']);
  expect(model.index.all.map(({ event }) => event.id)).toEqual([`news-${DAY}`]);
  expect(model.revision).toBe(revision + 1);
});

test.each<[string, object]>([
  ['corrected details of the symbol', { symbol: { ...symbol, timezone: 'America/New_York' } }],
  ['another interval', { interval: '1W' }],
  ['the first bar that there is', { complete: false }],
  ['as many bars of other times', { bars: [0, 1, 7].map((i) => bar(i * DAY)) }],
])('%s: each event is placed again', (_, change) => {
  const model = new EventModel();
  model.setKinds(['trade'], []);
  model.setEvents([trade(2 * DAY)]);
  model.setBars(dataOf(3));
  const { index, revision } = model;
  model.setBars({ ...dataOf(3), ...change });
  expect(model.index).not.toBe(index);
  expect(model.revision).toBe(revision);
});

test('the same lists of kinds are no change, and each of the two alone is one', () => {
  const model = new EventModel();
  const [available, hidden] = [['trade', 'news'], ['news']];
  model.setKinds(available, hidden);
  model.setKinds(available, hidden);
  expect(model.revision).toBe(1);
  model.setKinds(available, []);
  model.setKinds(['trade'], hidden);
  expect(model.revision).toBe(3);
});

test('a chart without bars has no signs', () => {
  const model = new EventModel();
  model.setKinds(['trade'], []);
  model.setEvents([trade(0)]);
  expect(model.index).toEqual({ all: [], slots: [] });
  model.setBars(dataOf(0));
  expect(model.index).toEqual({ all: [], slots: [] });
});
