import { expect, type Page } from '@playwright/test';
import { react18 } from '../../playwright.config.ts';
import { mountLive, test } from './wrapper-setup.ts';

export { calls, expectLive, picture, seen, test } from './wrapper-setup.ts';

declare global {
  interface Window {
    arrive(): void; // gives what the test holds back: a page of bars, the code of a module
  }
}

/** Runs the tests with both versions. `version` is 18 or 19. */
export function onEachReact(tests: (version: number) => void): void {
  test.describe('React 19', () => tests(19));
  test.describe('React 18', () => {
    test.use({ baseURL: react18 });
    tests(18);
  });
}

export async function open(page: Page, version: number): Promise<void> {
  await page.goto('/test/browser/react.html');
  await page.waitForFunction(() => window.react);
  expect(await page.evaluate(() => window.react.version)).toMatch(new RegExp(`^${version}\\.`));
}

/** Opens the page with one chart in window.app, and waits until it is live. */
export const mount = (page: Page, version: number) => mountLive(page, (page) => open(page, version));
