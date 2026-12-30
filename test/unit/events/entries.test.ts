import { expect, test } from 'vitest';
import { entriesOf, PAGE, pageOf } from '../../../src/events/entries.ts';
import { indexOf } from '../../../src/events/groups.ts';
import { placeIn } from '../../../src/events/periods.ts';
import { news, trade } from '../../helpers/some-events.ts';
import type { ChartEvent } from '../../../src/events/types.ts';

const DAY = 86_400_000;
const bars = Array.from({ length: 10 }, (_, i) => ({ time: i * DAY }));
const indexed = (events: readonly ChartEvent[]) =>
  indexOf(
    events,
    ['trade', 'earnings', 'news'],
    'UTC',
    placeIn({ bars, interval: '1D', complete: true }, { timezone: 'UTC' }, null),
  );

test('the list has what is in sight, then what waits for a bar, what comes and what has no date', () => {
  const pending: ChartEvent = { symbolId: 'AAPL', id: 'pending', kind: 'earnings', time: null, period: 'Q3' };
  const [before, first, last, after] = [trade(2 * DAY), trade(3 * DAY), trade(6 * DAY + 5), trade(7 * DAY)];
  const [weekend, soon, far] = [news(11 * DAY), news(14 * DAY), news(60 * DAY)];
  // It is executed, whatever the clock of this computer says.
  const early = trade(13 * DAY);
  const index = indexed([soon, pending, far, early, after, weekend, last, before, first]);
  const found = entriesOf(index, { from: 3, to: 6 }, 12 * DAY).map(({ placed, section }) => [section, placed.event.id]);
  expect(found).toEqual([
    ['view', first.id],
    ['view', last.id],
    ['waiting', weekend.id],
    ['waiting', early.id],
    ['upcoming', soon.id],
    ['pending', 'pending'],
  ]);
});

test('10,000 are 200 pages, and a page that is gone is the last one', () => {
  const all = Array.from({ length: 10_000 }, (_, i) => i);
  expect(pageOf(all, 0)).toMatchObject({ first: 0, hasMore: true });
  expect(pageOf(all, 199)).toMatchObject({ first: 9950, hasMore: false });
  expect(pageOf(all, 199).items).toHaveLength(PAGE);
  expect(pageOf(all.slice(0, 51), 199)).toEqual({ page: 1, first: 50, items: [50], hasMore: false });
  expect(pageOf([], 3)).toEqual({ page: 0, first: 0, items: [], hasMore: false });
});
