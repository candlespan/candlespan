// How much of history a script loads, with a market of minute bars around the clock and a datafeed that counts its requests.
import { expect, test, type Page } from '@playwright/test';
import type { Bar } from '../../src/types.ts';
import { open } from './chart-setup.ts';

declare global {
  interface Window {
    historyBars: Bar[];
    /** How many bars each request gave. */
    historyPages: number[];
  }
}

/** A chart with one script whose plot is `value`, over a market of `count` bars up to `end`. */
async function mountScript(
  page: Page,
  start: string,
  { count = 60_000, end = Date.UTC(2026, 5, 11, 13, 7) } = {},
): Promise<void> {
  await open(page);
  await page.evaluate(
    ({ start, count, end }) => {
      const { harness } = window;
      const all = harness.generateBars(count, { step: 60_000, start: end - (count - 1) * 60_000 });
      window.historyBars = all;
      window.historyPages = [];
      const datafeed = new harness.FakeDatafeed();
      datafeed.getBars = async ({ before = Infinity, limit = 1000 }: { before?: number; limit?: number }) => {
        const until = all.findIndex(({ time }) => time >= before);
        const given = all.slice(0, until < 0 ? undefined : until).slice(-limit);
        window.historyPages.push(given.length);
        return given;
      };
      const averages = harness.stored();
      const { history: _, ...definition } = averages.program!.definition;
      const code = `const { script, sma } = require('@candlespan/scripts/sdk')
exports.default = script({ plots: { value: { type: 'line' } }, start() { ${start} } })`;
      const plots = { value: { type: 'line', color: 'fastColor' } } as const;
      const mine = {
        ...averages,
        name: 'Mine',
        source: null,
        program: { ...averages.program!, code, definition: { ...definition, plots } },
      };
      const scripts = harness.scripts({ sandbox: '/sandbox.html', storage: { load: async () => [mine] } });
      const modules = [harness.indicators({ available: [scripts], initial: [{ id: mine.id }] })];
      window.chart = harness.mount({ chart: { datafeed, interval: '1m', timezone: 'Etc/UTC', modules } });
    },
    { start, count, end },
  );
}

const row = (page: Page) => page.locator('[data-part=legend-row]').filter({ hasText: 'Mine' });
const loaded = (page: Page) => page.evaluate(() => window.historyPages.reduce((sum, count) => sum + count, 0));

test('an average by hand has the number of a run over all of history, and a tenth of it is loaded', async ({
  page,
}) => {
  await mountScript(
    page,
    'let mean = NaN; return ({ close }) => ({ value: (mean = Number.isNaN(mean) ? close : mean + (close - mean) / 100) })',
  );
  const right = await page.evaluate(() =>
    window.historyBars.reduce((mean, { close }) => (Number.isNaN(mean) ? close : mean + (close - mean) / 100), NaN),
  );
  await expect(row(page)).toContainText(right.toFixed(2));
  expect(await loaded(page)).toBeLessThanOrEqual(6000);
});

for (const hour of [13, 23]) {
  test(`the high of yesterday at ${hour}:07 is that of the whole day`, async ({ page }) => {
    await mountScript(
      page,
      'let last = NaN, high = NaN; return (bar) => { if (bar.newDay) { last = high; high = bar.high } high = Math.max(high, bar.high); return { value: last } }',
      { end: Date.UTC(2026, 5, 11, hour, 7) },
    );
    const right = await page.evaluate(() => {
      const day = (time: number) => new Date(time).getUTCDate();
      return Math.max(
        ...window.historyBars
          .slice(-3000)
          .filter(({ time }) => day(time) === 10)
          .map(({ high }) => high),
      );
    });
    await expect(row(page)).toContainText(right.toFixed(2));
    expect(await loaded(page)).toBeLessThan(10_000);
  });
}

test('an average of 60,000 bars: the row says why there is none, and nothing more is loaded', async ({ page }) => {
  await mountScript(page, 'const mean = sma(60_000); return ({ close }) => ({ value: mean(close) })');
  await expect(row(page)).toContainText('needs more history than this page allows', { timeout: 20_000 });
  const before = await loaded(page);
  expect(before).toBeLessThanOrEqual(51_000);
  await page.waitForTimeout(500);
  expect(await loaded(page)).toBe(before);
});
