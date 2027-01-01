// Prices that come late say so wherever the chart shows them, while the connection counts as live.
import { expect, test, type Page } from '@playwright/test';
import { add, mount as mountCompare, rows } from './compare-setup.ts';
import { confirmLive, expectCandles, nextFrame, open } from './chart-setup.ts';
import { errors } from './modules-setup.ts';

/** What stands below the prices of the legend. */
const note = (page: Page, text: string) => page.locator('[data-part=legend-row]', { hasText: text });
const seen = (page: Page) =>
  page.evaluate(() => {
    const { chart } = window.chart;
    const name = document.querySelector('[aria-roledescription=chart]')!.getAttribute('aria-label');
    return { name, live: chart.state.live, notices: window.notices };
  });

declare global {
  interface Window {
    notices: readonly string[] | undefined;
  }
}

async function mountLate(page: Page, polish = false): Promise<void> {
  await open(page);
  await page.evaluate((polish) => {
    const { mount, quote, language, pl } = window.harness;
    window.chart = mount({
      info: { delayed: 900_000 },
      chart: {
        modules: [quote(), ...(polish ? [language(pl)] : [])],
        onReadout: (readout) => void (window.notices = readout?.notices),
      },
    });
  }, polish);
  await expectCandles(page);
  await confirmLive(page);
  await nextFrame(page);
}

test('the legend, the quote, the page and a screen reader learn of the delay, and nobody of a lost connection', async ({
  page,
}) => {
  await mountLate(page);
  await expect(note(page, 'Delayed by 15 min')).toBeVisible();
  await expect(page.locator('[data-part=quote]')).toContainText('Delayed by 15 min');
  const { name, live, notices } = await seen(page);
  expect(name).toMatch(/, Delayed by 15 min$/);
  expect([live, notices]).toEqual([true, ['Delayed by 15 min']]);
  await expect(page.getByText('Not live')).toHaveCount(0);

  await page.evaluate(() => window.chart.feed.disconnect());
  await expect(page.locator('[data-part=quote]')).toContainText('Not live · Delayed by 15 min');
  expect(await errors(page)).toEqual([]);
});

test('a symbol without a delay takes the words away', async ({ page }) => {
  await mountLate(page);
  await page.evaluate(() => {
    const { chart, feed } = window.chart;
    const { delayed: _, ...info } = feed.info;
    feed.info = { ...info, id: 'NEXT', name: 'NEXT' };
    feed.pages = [window.harness.generateBars(120, { step: 86_400_000 })];
    chart.update({ symbol: 'NEXT' });
  });
  await expect.poll(async () => (await seen(page)).name).toMatch(/^NEXT, 1D, \d/);
  await expect(page.getByText('Delayed')).toHaveCount(0);
  await expect.poll(async () => (await seen(page)).notices).toEqual([]);
});

test('also without a legend, and in Polish', async ({ page }) => {
  await mountLate(page, true);
  await page.evaluate(() => window.chart.chart.update({ legend: false }));
  await expect(note(page, 'Opóźnienie 15 min')).toBeVisible();
});

test('a compared symbol says it in its own row', async ({ page }) => {
  await mountCompare(page);
  await page.evaluate(() => {
    const { feed } = window;
    const resolve = feed.resolveSymbol.bind(feed);
    feed.resolveSymbol = async (symbol) => ({ ...(await resolve(symbol)), delayed: 'end-of-day' });
  });
  await add(page, 'sp');
  await expect.poll(() => rows(page)).toEqual(['SPX +6.00% 53.00 | End-of-day prices']);
});
