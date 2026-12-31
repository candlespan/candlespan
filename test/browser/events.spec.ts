import { expect, test } from '@playwright/test';
import type { EventsApi } from '../../src/events.ts';
import { dividend, trade } from '../helpers/some-events.ts';
import { api, closeOf, DAY, FIRST, mountEvents, painted, placeOf } from './events-setup.ts';

/** Colors that nothing else in the picture has. */
const LOOKS = { trade: { color: '#ff00ff' }, dividend: { color: '#00ffff' } };
const [PINK, CYAN] = ['#ff00ff', '#00ffff'];
/** Of the 120 made-up days, by the days before the newest one. At an hour in which they trade. */
const at = (back: number) => FIRST + (119 - back) * DAY + 15 * 3_600_000;

test('a buy, a sell and a dividend stand at their bars, and another list takes their place', async ({ page }) => {
  await mountEvents(page, { looks: LOOKS });
  const [bought, sold] = [await closeOf(page, 7), await closeOf(page, 4)];
  const list = [
    trade(at(7), { price: bought }),
    trade(at(4), { side: 'sell', price: sold }),
    dividend(new Date(at(2)).toISOString().slice(0, 10)),
  ];
  await api(page, (events, list) => events.update({ source: list }), list);
  const [buy, sell, ex] = [await placeOf(page, 7, bought), await placeOf(page, 4, sold), await placeOf(page, 2)];
  // The tip is at the price: a buy lies below it, and a sell above. A buy is only an outline, with few pixels of its full color.
  expect(await painted(page, { x: buy.x, y: buy.y + 7 }, PINK, 7)).toBeGreaterThan(6);
  expect(await painted(page, { x: buy.x, y: buy.y - 9 }, PINK, 7)).toBe(0);
  expect(await painted(page, { x: sell.x, y: sell.y - 7 }, PINK, 7)).toBeGreaterThan(40);
  expect(await painted(page, { x: sell.x, y: sell.y + 9 }, PINK, 7)).toBe(0);
  const inRow = { x: ex.x, y: ex.height - 22 };
  expect(await painted(page, inRow, CYAN)).toBeGreaterThan(15);

  await api(page, (events, list) => events.update({ source: list }), [list[1]!]);
  expect(await painted(page, { x: buy.x, y: buy.y + 7 }, PINK)).toBe(0);
  expect(await painted(page, inRow, CYAN)).toBe(0);
  expect(await painted(page, { x: sell.x, y: sell.y - 7 }, PINK, 7)).toBeGreaterThan(40);
});

test('events of another market with the same name are not shown', async ({ page }) => {
  await mountEvents(page, { looks: LOOKS }, { info: { id: 'XNAS:AAPL', name: 'AAPL' } });
  await api(page, (events, list) => events.update({ source: list }), [
    dividend('2026-04-28'),
    dividend('2026-04-26', { symbolId: 'XNAS:AAPL' }),
  ]);
  const [other, own] = [await placeOf(page, 2), await placeOf(page, 4)];
  expect(new Date(own.time).toISOString()).toContain('2026-04-26');
  expect(await painted(page, { x: own.x, y: own.height - 22 }, CYAN)).toBeGreaterThan(15);
  expect(await painted(page, { x: other.x, y: other.height - 22 }, CYAN)).toBe(0);
});

for (const scale of ['percent', 'logarithm', 'heikin-ashi'] as const) {
  test(`a trade from before a split stands at its price of today, also with the scale or type "${scale}"`, async ({
    page,
  }) => {
    await mountEvents(page, { looks: LOOKS }, {}, { scale });
    const close = await closeOf(page, 4);
    await api(page, (events, list) => events.update({ source: list }), [
      trade(at(4), { side: 'sell', price: 2 * close, chartPrice: close }),
    ]);
    const { x, y } = await placeOf(page, 4, close);
    expect(await painted(page, { x, y: y - 7 }, PINK, 7)).toBeGreaterThan(40);
    expect(await painted(page, { x, y: y + 9 }, PINK, 7)).toBe(0);
  });
}

test('a trade whose price on this chart nobody knows stands in the row, and never at a price', async ({ page }) => {
  await mountEvents(page, { looks: LOOKS });
  const close = await closeOf(page, 4);
  await api(page, (events, list) => events.update({ source: list }), [
    trade(at(4), { side: 'sell', price: close, chartPrice: null }),
  ]);
  const { x, y, height } = await placeOf(page, 4, close);
  expect(await painted(page, { x, y }, PINK)).toBe(0);
  expect(await painted(page, { x, y: height - 22 }, PINK)).toBeGreaterThan(15);
});

test('a source is asked for the dates in sight, tells a fill that is new, and can fail and be asked again', async ({
  page,
}) => {
  await mountEvents(page, { looks: LOOKS });
  const close = await closeOf(page, 4);
  await page.evaluate(
    ({ old, fresh }) => {
      const shared = { requests: [] as { from: number; to: number }[], isDown: false, tellFill: () => {}, stops: 0 };
      Object.assign(window, { shared });
      (window.chart.chart.modules as unknown as { events: EventsApi }).events.update({
        source: {
          getEvents(request) {
            shared.requests.push(request);
            if (shared.isDown) {
              throw new Error('The server is down');
            }
            return [old];
          },
          watch(_symbolId, tell) {
            shared.tellFill = () => tell({ changed: [fresh] });
            return () => void shared.stops++;
          },
        },
      });
    },
    {
      old: trade(at(6), { side: 'sell', price: close, chartPrice: null }),
      fresh: trade(at(4), { side: 'sell', price: close }),
    },
  );
  const shared = <Result>(read: string) => page.evaluate(`(${read})(window.shared)`) as Promise<Result>;
  const [row, fill] = [await placeOf(page, 6), await placeOf(page, 4, close)];
  const inRow = () => painted(page, { x: row.x, y: row.height - 22 }, PINK);
  const atPrice = () => painted(page, { x: fill.x, y: fill.y - 7 }, PINK, 7);
  await expect.poll(inRow).toBeGreaterThan(15);
  expect(await atPrice()).toBe(0);
  // The made-up bars end long ago, so what comes from now on is a request of its own.
  const [request, coming] = await shared<{ from: number; to: number }[]>('(it) => it.requests');
  expect(request!.from).toBeLessThan(at(6));
  expect(request!.to).toBeGreaterThan(at(0));
  expect(coming!.from).toBeGreaterThan(request!.to);
  expect(coming!.to).toBeGreaterThan((await page.evaluate(() => Date.now())) + 30 * DAY);

  await shared('(it) => it.tellFill()');
  expect(await atPrice()).toBeGreaterThan(40);
  expect(await shared('(it) => it.requests.length')).toBe(2);

  await shared('(it) => void (it.isDown = true)');
  await api(page, (events) => events.reload());
  await expect(page.locator('span', { hasText: 'Events unavailable' })).toBeVisible();
  expect(await inRow()).toBe(0);
  await shared('(it) => void (it.isDown = false)');
  await api(page, (events) => events.reload());
  await expect.poll(inRow).toBeGreaterThan(15);
  await expect(page.locator('span', { hasText: 'Events unavailable' })).toHaveCount(0);
  // Signed out: nothing of the account is left, and its connection is over.
  await api(page, (events) => events.update({ source: [] }));
  expect(await inRow()).toBe(0);
  expect(await shared('(it) => it.stops')).toBe(3);
});
