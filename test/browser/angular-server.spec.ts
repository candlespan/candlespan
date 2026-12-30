// What a server has rendered is taken over by the browser.
import { expect } from '@playwright/test';
import { readFileSync } from 'node:fs';
import { rendered } from '../helpers/angular-server.ts';
import { FakeDatafeed } from '../helpers/fake-datafeed.ts';
import { test } from './wrapper-setup.ts';

declare global {
  interface Window {
    feedOfServerPage: FakeDatafeed;
  }
}

test('no mismatch, the same element, one chart, one load', async ({ page }) => {
  const file = new URL('./angular-server.html', import.meta.url);
  const body = await rendered(
    { symbol: 'AAPL', interval: '1D', datafeed: new FakeDatafeed() },
    readFileSync(file, 'utf8'),
  );
  await page.route('**/angular-server.html', (route) => route.fulfill({ contentType: 'text/html', body }));
  // Angular would say in the console that it has rendered anew, and `test` fails for that.
  await page.addInitScript(() => {
    document.addEventListener('DOMContentLoaded', () =>
      Object.assign(document.querySelector('candlespan-chart')!, { isOfServer: true }),
    );
  });
  await page.goto('/test/browser/angular-server.html');
  await expect(page.locator('p')).toHaveText('ready');
  await expect(page.locator('candlespan-chart > [role=group]')).toHaveCount(1);
  expect(
    await page.evaluate(
      () => (document.querySelector('candlespan-chart') as unknown as { isOfServer?: boolean }).isOfServer,
    ),
  ).toBe(true);
  expect(
    (await page.evaluate(() => window.feedOfServerPage.calls)).filter((call) => call === 'resolve AAPL'),
  ).toHaveLength(1);
});
