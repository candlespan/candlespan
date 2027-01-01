// Alerts of this browser only: the chart watches the prices, and the record is in the database that all tabs share.
import { expect, test, type Page } from '@playwright/test';
import type { AlertsApi } from '../../src/alerts.ts';
import { nextFrame, open } from './chart-setup.ts';
import { ready } from './input-setup.ts';

declare global {
  interface Window {
    /** Of `onFire`. */
    firedHere: number[];
  }
}

/** A chart with the alerts of "ann" in this browser. */
async function visit(page: Page): Promise<Page> {
  await ready(page);
  await begin(page);
  // Its symbol is known with the first picture.
  await nextFrame(page);
  return page;
}

async function begin(page: Page): Promise<void> {
  await page.evaluate(() => {
    const { alerts, contextMenu, localAlerts } = window.harness;
    // Only what a test sends is a price.
    window.chart.feed.trades = false;
    window.firedHere = [];
    const module = alerts({
      source: localAlerts({ user: 'ann', feed: 'demo' }),
      onFire: ({ fired }) => void window.firedHere.push(fired.price),
    });
    window.chart.chart.update({ modules: [module, contextMenu()] });
  });
  await expect.poll(() => now(page).then(({ status }) => status)).toBe('ready');
}

const now = (page: Page) =>
  page.evaluate(() => {
    const { status, all, active } = (window.chart.chart.modules as unknown as { alerts: AlertsApi }).alerts.now;
    return {
      status,
      active: active.length,
      fired: all.map((each) => each.fired?.price ?? null),
      told: window.firedHere,
    };
  });

/** The price of now, as a server sends it: to everybody who has subscribed. */
const trade = (page: Page, ...prices: number[]) =>
  page.evaluate((prices) => {
    const { feed } = window.chart;
    const bar = window.harness.generateBars(120, { step: 86_400_000 }).at(-1)!;
    for (const close of prices) {
      for (const { onBar } of [...feed.handlers]) {
        onBar({ ...bar, high: Math.max(bar.high, 200), low: Math.min(bar.low, 1), close });
      }
    }
  }, prices);

/** How many streams of prices are open: that of the chart, and one more while an alert waits. */
const streams = (page: Page) =>
  page.evaluate(() => {
    const { calls } = window.chart.feed;
    return calls.filter((call) => call === 'subscribe').length - calls.filter((call) => call === 'unsubscribe').length;
  });

const add = async (page: Page, price: number) => {
  // A trader sets it on what is drawn.
  await nextFrame(page);
  await page.evaluate(
    (price) => (window.chart.chart.modules as unknown as { alerts: AlertsApi }).alerts.add({ symbolId: 'AAPL', price }),
    price,
  );
  await nextFrame(page);
  await expect.poll(() => streams(page)).toBe(2);
};

/** As a browser does it when another tab is in front. */
const setHidden = (page: Page, hidden: boolean) =>
  page.evaluate((hidden) => {
    Object.defineProperty(document, 'hidden', { configurable: true, value: hidden });
    Object.defineProperty(document, 'visibilityState', { configurable: true, value: hidden ? 'hidden' : 'visible' });
    document.dispatchEvent(new Event('visibilitychange'));
  }, hidden);

test('a page in the background gets 99 and then 101, and the alert at 100 fires once', async ({ page }) => {
  await visit(page);
  await trade(page, 99);
  await add(page, 100);
  await setHidden(page, true);
  await trade(page, 99, 101);
  await expect.poll(() => now(page)).toEqual({ status: 'ready', active: 0, fired: [101], told: [101] });
  await trade(page, 99, 101);
  await setHidden(page, false);
  await trade(page, 99, 101);
  await nextFrame(page);
  expect(await now(page)).toEqual({ status: 'ready', active: 0, fired: [101], told: [101] });
});

test('a tab that was opened in the background and never seen watches too', async ({ page, context }) => {
  await visit(page);
  await trade(page, 99);
  await add(page, 100);
  const other = await context.newPage();
  await open(other);
  await setHidden(other, true);
  await other.evaluate(() => {
    window.requestAnimationFrame = () => 0;
    window.chart = window.harness.mount({});
  });
  await begin(other);
  await expect.poll(() => streams(other)).toBe(2);
  await trade(other, 99, 101);
  await expect.poll(() => now(other)).toEqual({ status: 'ready', active: 0, fired: [101], told: [101] });
  await expect.poll(() => now(page)).toMatchObject({ fired: [101], told: [] });
});

test('99, 101 and 99 within one frame is a crossing', async ({ page }) => {
  await visit(page);
  await trade(page, 99);
  await add(page, 100);
  await trade(page, 101, 99);
  await expect.poll(() => now(page).then(({ told }) => told)).toEqual([101]);
});

test('two tabs see the same price: one alert, one record, one of them tells', async ({ page, context }) => {
  await visit(page);
  await trade(page, 99);
  await add(page, 100);
  const other = await visit(await context.newPage());
  await expect.poll(() => now(other).then(({ active }) => active)).toBe(1);
  await expect.poll(() => streams(other)).toBe(2);
  await trade(other, 99);
  await Promise.all([trade(page, 101), trade(other, 102)]);
  await expect.poll(async () => (await now(page)).told.length + (await now(other)).told.length).toBe(1);
  // Until both tabs have read the record: before it the price is null.
  await expect.poll(async () => (await now(page)).fired).toEqual([expect.any(Number)]);
  await expect.poll(async () => (await now(other)).fired).toEqual((await now(page)).fired);
  // And no second one comes later.
  await Promise.all([trade(page, 99, 101), trade(other, 99, 101)]);
  await nextFrame(page);
  await nextFrame(other);
  expect((await now(page)).told.length + (await now(other)).told.length).toBe(1);
});

test('the data are cleared in another tab: a new alert counts at once in all of them', async ({ page, context }) => {
  await visit(page);
  await trade(page, 99);
  for (const price of [150, 151, 152]) {
    await add(page, price);
  }
  const other = await visit(await context.newPage());
  await expect.poll(async () => (await now(other)).fired).toHaveLength(3);
  await other.evaluate(() => window.harness.removeLocalData('ann'));
  // Resolves when it is saved, and that took most of a minute.
  await add(page, 100);
  for (const each of [page, other]) {
    await expect.poll(async () => (await now(each)).fired).toEqual([null]);
  }
  await trade(page, 101);
  await expect.poll(async () => (await now(page)).told).toEqual([101]);
});

test('after a reload the record is there, nothing is told again, and what was crossed meanwhile is not made up', async ({
  page,
}) => {
  await visit(page);
  await trade(page, 99);
  await add(page, 100);
  await add(page, 105);
  await trade(page, 101);
  await expect.poll(() => now(page).then(({ told }) => told)).toEqual([101]);
  await visit(page);
  await expect.poll(() => now(page)).toMatchObject({ active: 1, told: [] });
  await expect.poll(() => streams(page)).toBe(2);
  // The first price of this visit is above the second alert.
  await page.evaluate(() => window.chart.feed.handlers.forEach(({ onDisconnect }) => onDisconnect()));
  await trade(page, 110);
  await nextFrame(page);
  expect(await now(page)).toMatchObject({ active: 1, told: [] });
  await trade(page, 105);
  await expect.poll(() => now(page).then(({ told }) => told)).toEqual([105]);
});

test('it asks for one more stream while an alert waits, and ends it with the last one', async ({ page }) => {
  await visit(page);
  await trade(page, 99);
  expect(await streams(page)).toBe(1);
  await add(page, 100);
  await trade(page, 101);
  await expect.poll(() => streams(page)).toBe(1);
});

test('a chart of weeks that are built from days gets the prices of the days', async ({ page }) => {
  await ready(page);
  await page.evaluate(() => {
    const { chart, feed } = window.chart;
    feed.info.hours = '24/7';
    feed.pages = [window.harness.generateBars(120, { step: 86_400_000 })];
    chart.update({ datafeed: window.harness.builtIntervals(feed, { '1W': '1D' }), interval: '1W' });
  });
  await begin(page);
  await expect.poll(() => page.evaluate(() => window.chart.chart.state.status)).toBe('ready');
  // The week on the chart has shown this price, so the next one is there from the other side.
  await trade(page, 99);
  await nextFrame(page);
  // The alerts ask for the symbol again, and with that this datafeed forgets its page.
  await page.evaluate(() => {
    window.chart.feed.pages = [window.harness.generateBars(120, { step: 86_400_000 })];
  });
  await add(page, 100);
  await trade(page, 101);
  await expect.poll(() => now(page)).toEqual({ status: 'ready', active: 0, fired: [101], told: [101] });
  expect(await page.evaluate(() => window.chart.errors.map(({ message }) => message))).toEqual([]);
});
