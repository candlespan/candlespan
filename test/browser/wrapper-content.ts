// A component of the page in a panel or a dialog of the chart. For every wrapper.
import { expect, type Page } from '@playwright/test';
import { nextFrame } from './chart-setup.ts';
import { expectLive, seen, test, type Open } from './wrapper-setup.ts';

async function mountContent(page: Page, open: Open, isStrict = false): Promise<void> {
  await open(page);
  await page.evaluate((isStrict) => {
    Object.assign(window, { news: [], newsFails: false });
    window.app = window.wrapper.mountContent(isStrict);
  }, isStrict);
  await expectLive(page);
}

export const button = (page: Page, name: string) => page.locator('button[aria-expanded]').filter({ hasText: name });
const panel = (page: Page) => page.getByRole('region', { name: 'News' });
const news = (page: Page) => page.evaluate(() => window.news.splice(0));

export function testContent(open: Open, { logsCaught }: { logsCaught: boolean }): void {
  test('it has the contexts of the page and the state of the chart, and nothing is built again', async ({ page }) => {
    await mountContent(page, open);
    await button(page, 'News').click();
    await expect(panel(page).locator('output')).toHaveText('AAPL for Ann');
    await panel(page).locator('input').fill('abc');
    await page.evaluate(() => window.rename('Eve'));
    await expect(panel(page).locator('output')).toHaveText('AAPL for Eve');
    await page.evaluate(() => window.app.ref.current!.update({ symbol: 'MSFT' }));
    await expect(panel(page).locator('output')).toHaveText('MSFT for Eve');
    await expect(panel(page).locator('input')).toHaveValue('abc');
    expect(await news(page)).toEqual(['mounted']);
    expect((await seen(page)).charts).toBe(1);
    await button(page, 'News').click();
    await expect(panel(page)).toHaveCount(0);
    await expect.poll(() => news(page)).toEqual(['unmounted']);
  });

  test('a dialog gives the focus to its first field, and back when it closes', async ({ page }) => {
    await mountContent(page, open);
    await button(page, 'Deposit').focus();
    await page.keyboard.press('Enter');
    await expect(page.getByRole('dialog').locator('input')).toBeFocused();
    await page.keyboard.press('Escape');
    await expect(page.getByRole('dialog')).toHaveCount(0);
    await expect(button(page, 'Deposit')).toBeFocused();
  });

  test('an error while it renders costs only the panel, and it can be tried again', async ({ page, logged }) => {
    // `logsCaught`: the framework writes down what a boundary has caught.
    await mountContent(page, open);
    await page.evaluate(async () => {
      window.newsFails = true;
      await window.app.set({ onError: (error) => void window.news.push(error.message) });
    });
    await button(page, 'News').click();
    await expect(panel(page).getByRole('alert')).toContainText('Could not be shown');
    expect(await news(page)).toEqual([expect.stringContaining('no news')]);
    if (logsCaught) {
      expect(logged.splice(0).length).toBeGreaterThan(0);
    }
    await page.evaluate(() => (window.newsFails = false));
    await panel(page).getByRole('button', { name: 'Retry' }).click();
    await expect(panel(page).locator('output')).toHaveText('AAPL for Ann');
    expect(await news(page)).toEqual(['mounted']);
  });

  test('the page goes while both are open, also in the strictest mode of the framework', async ({ page }) => {
    await mountContent(page, open, true);
    await button(page, 'News').click();
    await button(page, 'Deposit').click();
    await expect(page.getByRole('dialog').locator('output')).toHaveText('AAPL for Ann');
    await page.evaluate(() => window.app.unmount());
    await nextFrame(page);
    const all = await news(page);
    expect(all.filter((each) => each === 'mounted').length).toBe(all.length / 2);
    expect(await page.evaluate(() => window.app.box.innerHTML)).toBe('');
  });
}
