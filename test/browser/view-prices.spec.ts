// The range of the price axis, by code.
import { expect, test, type Page } from '@playwright/test';
import type { AnyModule } from '../../src/module-types.ts';
import type { ViewApi, WantedPrices } from '../../src/view.ts';
import { nextFrame } from './chart-setup.ts';
import { drag } from './input-setup.ts';
import { errors } from './modules-setup.ts';
import { mountView } from './view-setup.ts';

const now = async (page: Page) => {
  await nextFrame(page);
  return page.evaluate(() => window.view.prices.now);
};
const set = (page: Page, prices: WantedPrices) => page.evaluate((prices) => window.view.prices.set(prices), prices);

test('a fixed range stays with new prices, and goes with another symbol', async ({ page }) => {
  await mountView(page);
  const auto = (await now(page))!;
  expect(auto.isAuto).toBe(true);
  await set(page, { low: 50, high: 150 });
  expect(await now(page)).toEqual({ low: 50, high: 150, isAuto: false });
  await page.evaluate(() =>
    window.chart.feed.emit({ time: Date.UTC(2026, 8, 27), open: 100, high: 900, low: 1, close: 100, volume: 1 }),
  );
  expect(await now(page)).toEqual({ low: 50, high: 150, isAuto: false });
  await set(page, { isAuto: true });
  expect(await now(page)).toMatchObject({ isAuto: true });
  await set(page, { isAuto: false });
  const kept = (await now(page))!;
  expect(kept).toMatchObject({ isAuto: false });
  expect(kept.high).toBeGreaterThan(900);
  // What is read fits into `set`.
  await set(page, { isAuto: true });
  await set(page, kept);
  expect(await now(page)).toEqual(kept);
  await page.evaluate(() => void window.chart.chart.update({ symbol: 'OTHER' }));
  await expect.poll(() => now(page)).toMatchObject({ isAuto: true });
});

test('a trader loses a fixed range with the input that could move it', async ({ page }) => {
  await mountView(page);
  await set(page, { low: 50, high: 150 });
  await page.evaluate(() => window.chart.chart.update({ input: { priceAxis: false } }));
  expect(await now(page)).toMatchObject({ isAuto: true });
});

test('a listener hears of a trader who scales the axis, and of the way back', async ({ page }) => {
  await mountView(page);
  await page.evaluate(() => void window.view.prices.watch((prices) => window.changes.push(prices!.isAuto)));
  await drag(page, [780, 200], [780, 260]);
  await nextFrame(page);
  await page.mouse.dblclick(780, 200);
  await nextFrame(page);
  const heard = await page.evaluate(() => window.changes as boolean[]);
  expect(heard.filter((isAuto, i) => isAuto !== heard[i - 1])).toEqual([true, false, true]);
});

for (const chart of [{ input: { priceAxis: false } }, { priceAxis: false }, { input: false }] as const) {
  test(`with ${JSON.stringify(chart)} the range is that of the page alone`, async ({ page }) => {
    await mountView(page, { chart });
    const range = { low: 50, high: 150, isAuto: false };
    await set(page, range);
    await drag(page, [300, 200], [360, 300]);
    expect(await now(page)).toEqual(range);
    await page.evaluate(() => window.chart.chart.update({ grid: { vertical: true } }));
    expect(await now(page)).toEqual(range);
    // Other changes of the same groups. A trader still cannot scale.
    await page.evaluate((chart) => {
      const { input = {}, priceAxis = {} } = chart as { input?: object | false; priceAxis?: object | false };
      window.chart.chart.update({
        input: input && { ...input, wheel: false },
        priceAxis: priceAxis && { format: (price) => price.toFixed(1) },
      });
    }, chart);
    expect(await now(page)).toEqual(range);
    expect(await errors(page)).toEqual([]);
  });
}

test('a wrong range throws, and one without a place on a logarithm fits the bars', async ({ page }) => {
  await mountView(page);
  const thrown = await page.evaluate(() =>
    [
      { low: 2, high: 1 },
      { low: 1 },
      { low: 1, high: NaN },
      { low: 1, high: 1 + 1e-15 },
      {},
      { isAuto: 1 },
      { min: 1, max: 2 },
    ].map((prices) => {
      try {
        window.view.prices.set(prices as never);
        return null;
      } catch (error) {
        return String(error);
      }
    }),
  );
  expect(thrown).toEqual([
    'RangeError: view.prices: "low" must be below "high", got 2 and 1',
    'RangeError: view.prices: "low" must be below "high", got 1 and undefined',
    'RangeError: view.prices: "low" must be below "high", got 1 and NaN',
    'RangeError: view.prices: "low" must be below "high", got 1 and 1.000000000000001',
    'TypeError: view.prices: needs "low" and "high", or "isAuto"',
    'TypeError: view.prices: "isAuto" must be a boolean, got number',
    'TypeError: view.prices: unknown option "min"',
  ]);
  await page.evaluate(() => {
    const {
      harness,
      chart: { chart },
    } = window;
    chart.update({ modules: [harness.view() as AnyModule, harness.logScale()] });
    window.view = (chart.modules as unknown as { view: ViewApi }).view;
  });
  await set(page, { low: 50, high: 200 });
  expect(await now(page)).toEqual({ low: 50, high: 200, isAuto: false });
  await set(page, { low: -5, high: 200 });
  expect(await now(page)).toMatchObject({ isAuto: true });
});
