// For the tests of all wrappers. Each has a page with window.wrapper, see wrapper-page.ts, and `open` goes there.
import { expect, test as base, type Page } from '@playwright/test';
import type {} from './wrapper-page.ts';

export type Open = (page: Page) => Promise<void>;

/** Fails a test that leaves an error or a warning in the console, such as one of the framework. Expected ones are taken out. */
export const test = base.extend<{ logged: string[] }>({
  logged: [
    async ({ page }, use) => {
      const logged: string[] = [];
      page.on('pageerror', (error) => logged.push(`uncaught ${error.message}`));
      page.on('console', (message) => {
        // Chromium warns about a test that reads pixels.
        const reading = /GL Driver|willReadFrequently/.test(message.text());
        // Firefox tells when our part of a Worker tries whether a text can become code.
        const trying = message.text().includes('blocked a JavaScript eval (script-src)');
        if (['error', 'warning'].includes(message.type()) && !reading && !trying) {
          logged.push(message.text());
        }
      });
      await use(logged);
      expect(logged).toEqual([]);
    },
    { auto: true },
  ],
});

/** Opens the page with one chart in window.app, and waits until it is live. */
export async function mountLive(page: Page, open: Open): Promise<void> {
  await open(page);
  // With a price right after the subscription. Without one the chart asks for a second page, and on a slow machine in the middle of a test.
  await page.evaluate(
    () => void (window.app = window.wrapper.mount({ datafeed: window.wrapper.feed({ trades: true }) })),
  );
  await expectLive(page);
}

export const expectLive = (page: Page) =>
  expect.poll(() => page.evaluate(() => window.app.ref.current!.state.live)).toBe(true);

export const calls = (page: Page) => page.evaluate(() => window.app.feed.calls);

/** Without the pages of bars. A chart that hears no price asks for one more after a while, and that is no second load. */
export const loads = async (page: Page) => (await calls(page)).filter((call) => !call.startsWith('bars'));

export const seen = (page: Page) => page.evaluate(() => window.app.seen);

export const picture = (page: Page) => page.evaluate(() => window.app.canvas().toDataURL());
