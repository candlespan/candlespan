import { expect, test, vi } from 'vitest';
import { indexOf, membersOf, signsOf, TARGET, TIGHT, type EventIndex } from '../../../src/events/groups.ts';
import { hitOf, signAt } from '../../../src/events/hits.ts';
import { countText, type Drawn } from '../../../src/events/paint.ts';
import { placeIn } from '../../../src/events/periods.ts';
import type { ChartEvent } from '../../../src/events/types.ts';
import { dividend, news, trade } from '../../helpers/some-events.ts';

const DAY = 86_400_000;
const indexed = (events: readonly ChartEvent[], count = 1000): EventIndex => {
  const bars = Array.from({ length: count }, (_, i) => ({ time: i * DAY }));
  return indexOf(
    events,
    ['trade', 'dividend', 'news'],
    'UTC',
    placeIn({ bars, interval: '1D', complete: true }, { timezone: 'UTC' }, null),
  );
};
/** 800 by 400 px, with the first bar at `left`. */
const paneOf = (barWidth: number, left = 100) => ({
  from: Math.max(0, Math.floor(-left / barWidth)),
  to: Math.min(999, Math.ceil((800 - left) / barWidth)),
  width: 800,
  height: 400,
  legendHeight: 20,
  x: (index: number) => left + index * barWidth,
  y: (price: number) => 200 - (price - 100) * 10,
});
const day = (index: number) => news(index * DAY);

test('from 44 px on they are two signs, and a chain of near ones is not one', () => {
  const xs = (days: readonly number[]) =>
    signsOf(indexed(days.map(day)), paneOf(1)).map(({ x, counts }) => [x, counts.total]);
  expect(xs([0, 43])).toEqual([[100, 2]]);
  expect(xs([0, 44])).toEqual([
    [100, 1],
    [144, 1],
  ]);
  expect(xs([0, 30, 60, 90])).toEqual([
    [100, 2],
    [160, 2],
  ]);
});

test('trades of both sides near each other go to the row, and those of one side and price share a triangle', () => {
  const [buy, sell] = [trade(0), trade(DAY, { side: 'sell' })];
  expect(signsOf(indexed([buy, sell]), paneOf(20))).toMatchObject([
    { isAtPrice: false, counts: { total: 2, buys: 1, sells: 1 } },
  ]);
  // The same millisecond, side and price: two executions are two.
  expect(signsOf(indexed([buy, trade(0, { id: 'twin' })]), paneOf(20))).toMatchObject([
    { isAtPrice: true, counts: { total: 2, buys: 2 } },
  ]);
  expect(signsOf(indexed([buy, trade(0, { id: 'other', price: 102.51 })]), paneOf(20))).toMatchObject([
    { isAtPrice: false, counts: { total: 2 } },
  ]);
});

test('without a finger trades stand closer to each other, and the row stays as it is', () => {
  const near = indexed([trade(0), trade(DAY, { side: 'sell' }), day(0), day(1)]);
  const of = (width: number, spacing?: number) =>
    signsOf(near, paneOf(width), spacing).map(({ isAtPrice, counts }) => [isAtPrice, counts.total]);
  expect(of(16, TIGHT)).toEqual([
    [true, 1],
    [true, 1],
    [false, 2],
  ]);
  expect(of(15, TIGHT)).toEqual([[false, 4]]);
  expect(of(16)).toEqual([[false, 4]]);
});

test('100 is 99+, and the sign knows all of them', () => {
  expect([99, 100, 10_000].map(countText)).toEqual(['99', '99+', '99+']);
  const index = indexed(Array.from({ length: 10_000 }, (_, i) => trade(3 * DAY + i, { price: 100 + (i % 7) })));
  const signs = signsOf(index, paneOf(20));
  expect(signs).toMatchObject([{ counts: { total: 10_000 } }]);
  expect(membersOf(signs[0]!, index)).toHaveLength(10_000);
});

/** Pseudo-random, and the same with every run. */
function dice(seed: number) {
  return (below: number) => {
    seed = (seed * 1_103_515_245 + 12_345) % 2_147_483_648;
    return Math.floor((seed / 2_147_483_648) * below);
  };
}

test('whatever is moved, zoomed and loaded: each one in sight is in exactly one sign, near its bar, and a sign has 44 px', () => {
  const roll = dice(7);
  const events = Array.from({ length: 400 }, (_, i): ChartEvent => {
    const time = roll(1000) * DAY;
    const id = `${i}`;
    return [
      trade(time, { id, side: roll(2) ? 'buy' : 'sell', price: 85 + roll(40) }),
      dividend(time, { id }),
      news(time, { id }),
    ][roll(3)]!;
  });
  const index = indexed(events);
  for (let round = 0; round < 200; round++) {
    const barWidth = 1 + roll(60);
    const pane = paneOf(barWidth, 100 - roll(Math.max(1, 1000 * barWidth - 700)));
    const spacing = round % 2 ? TARGET : TIGHT;
    const signs = signsOf(index, pane, spacing);
    const wanted = events
      .filter(({ time }) => (time as number) / DAY >= pane.from && (time as number) / DAY <= pane.to)
      .map(({ id }) => id);
    const found = signs.flatMap((sign) => membersOf(sign, index).map(({ event }) => event.id));
    expect(found.sort()).toEqual(wanted.sort());
    for (const sign of signs) {
      expect(sign.counts.total).toBe(membersOf(sign, index).length);
      const xs = membersOf(sign, index).map(({ event }) =>
        Math.min(778, Math.max(22, pane.x((event.time as number) / DAY))),
      );
      expect(Math.max(...xs) - Math.min(...xs)).toBeLessThan(44);
      if (sign.isAtPrice) {
        for (const { event } of membersOf(sign, index)) {
          expect(Math.abs(sign.y - pane.y((event as ChartEvent<'trade'>).price))).toBe(7);
        }
      }
      for (const other of signs) {
        if (other !== sign) {
          expect(Math.max(Math.abs(other.x - sign.x), Math.abs(other.y - sign.y))).toBeGreaterThanOrEqual(
            sign.isAtPrice && other.isAtPrice
              ? spacing
              : sign.isAtPrice || other.isAtPrice
                ? (spacing + TARGET) / 2
                : TARGET,
          );
        }
      }
    }
  }
});

test('the members of a sign are found after a new bar too', () => {
  const [sign] = signsOf(indexed([day(1)], 5), paneOf(20));
  expect(membersOf(sign!, indexed([day(1), day(2)], 6)).map(({ event }) => event.id)).toEqual([]);
  const event = day(1);
  const [same] = signsOf(indexed([event], 5), paneOf(20));
  expect(membersOf(same!, indexed([event, day(2)], 6)).map((each) => each.event)).toEqual([event]);
});

const drawnAt = (days: readonly number[]): Drawn[] =>
  signsOf(indexed(days.map(day)), paneOf(50)).map((sign) => ({ sign, halfWidth: 10, halfHeight: 10 }));

test('a finger has 22 px to each side, and a mouse what is painted with the reach of the chart', () => {
  const [drawn] = [drawnAt([0])];
  const finger = (x: number, y = 378) => signAt(drawn, { x, y, touch: true, reach: 22 })?.distance;
  expect([79, 121, 122, 78].map((x) => finger(x))).toEqual([0, 0, 0, 0]);
  expect([77, 123].map((x) => finger(x))).toEqual([undefined, undefined]);
  expect([finger(100, 357), finger(100, 355)]).toEqual([0, undefined]);
  const mouse = (x: number) => signAt(drawn, { x, y: 378, touch: false, reach: 6 })?.distance;
  expect([105, 114, 117].map(mouse)).toEqual([0, 4, undefined]);
  // Of two that a finger covers, the nearer one.
  expect(signAt(drawnAt([0, 1]), { x: 128, y: 378, touch: true, reach: 22 })?.drawn.sign.x).toBe(150);
});

test('a press, a menu and a title are gone with the events that they were about', () => {
  let revision = 1;
  const [press, run] = [vi.fn(), vi.fn()];
  const [drawn] = drawnAt([0]);
  const hit = hitOf(drawn!, 0, {
    revision: () => revision,
    title: () => 'A headline',
    press,
    items: () => [{ key: 'open', label: 'Open', run }],
    guarded: undefined,
    icon: undefined,
  });
  const at = {} as never;
  const items = (hit.items as (at: never) => readonly { run(): void }[])(at);
  expect(hit.title).toBe('A headline');
  hit.press!(at);
  items[0]!.run();
  expect([press.mock.calls.length, run.mock.calls.length]).toEqual([1, 1]);
  revision++;
  hit.press!(at);
  items[0]!.run();
  expect(hit.title).toBeUndefined();
  expect([press.mock.calls.length, run.mock.calls.length]).toEqual([1, 1]);
});
