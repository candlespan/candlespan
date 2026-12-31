import { expect, test, type Page } from '@playwright/test';
import { mount } from './chart-setup.ts';

// Nothing trades that would tell a chart what it has missed.

const asked = (page: Page) =>
  page.evaluate(() => window.chart.feed.calls.filter((call) => call === 'bars latest').length);
/** From now on the history says that the last bar has closed at this price. */
const closeAt = (page: Page, close: number) =>
  page.evaluate((close) => {
    const bars = window.harness.generateBars(120, { step: 86_400_000 });
    window.chart.feed.pages = [[...bars.slice(0, -1), { ...bars.at(-1)!, close, high: 200 }]];
  }, close);

async function expectLive(page: Page, price: string): Promise<void> {
  await expect(page.locator('[data-part=legend]')).toContainText(price);
  await expect(page.getByText('Not live')).toHaveCount(0);
}

test('the last trade before the close falls between history and subscription: shown after one more request', async ({
  page,
}) => {
  await mount(page, { pages: ['pending'] });
  await page.evaluate(() => {
    const { feed, chart } = window.chart;
    const bars = window.harness.generateBars(120, { step: 86_400_000 });
    feed.trades = false;
    feed.getBars = async ({ before }) => {
      if (before !== undefined) {
        return [];
      }
      return feed.handlers.length ? [...bars.slice(0, -1), { ...bars.at(-1)!, close: 105, high: 200 }] : bars;
    };
    chart.reload();
  });
  await expectLive(page, '105.00');
});

test('the device slept: every chart asks once', async ({ page }) => {
  await page.addInitScript(() => {
    const { now } = Date;
    Object.assign(window, { slept: 0 });
    Date.now = () => now() + (window as unknown as { slept: number }).slept;
  });
  await mount(page);
  await expect.poll(() => page.evaluate(() => window.chart.chart.state.live)).toBe(true);
  await page.waitForTimeout(2000);
  expect(await asked(page)).toBe(1);
  await closeAt(page, 105);
  await page.evaluate(() => Object.assign(window, { slept: 36_000_000 }));
  await expectLive(page, '105.00');
  await page.waitForTimeout(2000);
  expect(await asked(page)).toBe(2);
});
