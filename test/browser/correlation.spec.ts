// An indicator with bars of another symbol, on a chart that loads both. Its values are in test/unit/indicators/correlation.test.ts.
import { expect, test, type Page } from '@playwright/test';
import type { ManyFeed } from '../helpers/others.ts';
import { nextFrame, open } from './chart-setup.ts';
import { choiceIn, choose } from './choose.ts';
import { form, openForm } from './indicators-setup.ts';
import { errors } from './modules-setup.ts';

declare global {
  interface Window {
    feed: ManyFeed;
    save: object | undefined;
  }
}

const mount = async (
  page: Page,
  { symbol = 'SPX', polish = false, saved }: { symbol?: string; polish?: boolean; saved?: object } = {},
) => {
  await open(page);
  await page.evaluate(
    ({ symbol, polish, saved }) => {
      const { harness } = window;
      const feed = (window.feed = new harness.ManyFeed());
      feed.has('ACME', '1D', [1, 2, 3, 4, 5]);
      feed.has('SPX', '1D', [2, 1, 4, 3, 5]);
      feed.has('NDX', '1D', [-1, -2, -3, -4, -5]);
      const available = [harness.correlation(['SPX', 'NDX', 'NONE'])];
      const initial = [{ id: 'correlation', inputs: { length: 5, symbol } }];
      const modules = [
        ...(polish ? [harness.language(harness.pl)] : []),
        harness.indicators({ available, initial } as never),
      ];
      window.chart = harness.mount({
        bare: true,
        width: 800,
        height: 400,
        chart: {
          symbol: 'ACME',
          interval: '1D',
          datafeed: feed,
          modules,
          saved: saved as never,
          onSave: (next) => (window.save = next),
        },
      });
    },
    { symbol, polish, saved },
  );
  // The first chart of a fresh WebKit in the container takes 5 s for its second frame.
  await nextFrame(page);
};
const row = (page: Page) => page.locator('[data-part=legend-row]').filter({ hasText: /Correlation|Korelacja/ });

test('its value, and a price of the other symbol changes it', async ({ page }) => {
  await mount(page);
  // Worked out by hand: 8 of 10.
  await expect(row(page)).toContainText('Correlation 5 · SPX');
  await expect(row(page)).toContainText('0.80');
  // Deviations -2 -1 0 1 2 and 0 -1 2 1 -2: -2 of 10.
  await page.evaluate(() => window.feed.price('SPX', '1D', 0));
  await expect(row(page)).toContainText('-0.20');
  expect(await errors(page)).toEqual([]);
});

test('another symbol out of the settings, and it is there again after a reload', async ({ page }) => {
  await mount(page);
  await expect(row(page)).toContainText('0.80');
  await openForm(page, 'Correlation 5 · SPX');
  await choose(choiceIn(form(page), 'Symbol'), 'NDX');
  await expect(row(page)).toContainText('Correlation 5 · NDX');
  await expect(row(page)).toContainText('-1.00');
  await nextFrame(page);
  expect(await page.evaluate(() => [window.feed.live.get('SPX')!.length, window.feed.live.get('NDX')!.length])).toEqual(
    [0, 1],
  );
  await expect.poll(() => page.evaluate(() => JSON.stringify(window.save))).toContain('NDX');
  const saved = await page.evaluate(() => window.save);
  await mount(page, { saved: saved! });
  await expect(row(page)).toContainText('Correlation 5 · NDX');
  await expect(row(page)).toContainText('-1.00');
  expect(await errors(page)).toEqual([]);
});

test('one that is not there says why, and a button tries again', async ({ page }) => {
  await mount(page, { symbol: 'NONE' });
  await expect(row(page)).toContainText('Unknown symbol');
  // Never settles: the chart asks again by itself, and only a press takes the message away.
  await page.evaluate(() => (window.feed.resolveSymbol = () => new Promise(() => {})));
  await page.getByRole('button', { name: 'Try again: Correlation 5 · NONE' }).click();
  await expect(row(page)).not.toContainText('Unknown symbol');
});

test('in Polish', async ({ page }) => {
  await mount(page, { polish: true });
  await expect(row(page)).toContainText('Korelacja 5 · SPX');
  await expect(row(page)).toContainText('0,80');
});
