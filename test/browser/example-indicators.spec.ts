// The example examples/gallery/indicators: all indicators that come with it, so its menu is long.
import { expect, test, type Page } from '@playwright/test';
import { item, menuButton } from './indicators-setup.ts';

const search = (page: Page) => page.getByRole('textbox', { name: 'Search indicators' });
const rows = (page: Page) => page.locator('[data-part=legend-row]');
const items = (page: Page) => page.getByRole('menuitem');

/** The chart, without what `onChange` of the example writes. */
async function openExample(page: Page): Promise<string[]> {
  const problems: string[] = [];
  page.on('pageerror', (error) => problems.push(String(error)));
  page.on('console', (message) => message.type() === 'error' && problems.push(message.text()));
  await page.goto('/examples/gallery/indicators/');
  await expect(rows(page).filter({ hasText: 'BB 20 2' })).toContainText(/\d\.\d\d/);
  return problems;
}

test('its indicators have values, and a search finds one more', async ({ page }) => {
  const problems = await openExample(page);
  for (const name of ['VWAP', 'HMA 50', 'Stochastic 21 3 3']) {
    await expect(rows(page).filter({ hasText: name })).toContainText(/\d\.\d/, { timeout: 20_000 });
  }
  await menuButton(page).click();
  await expect(search(page)).toBeFocused();
  await expect(page.getByRole('group', { name: 'Averages' }).getByRole('menuitem')).toHaveCount(12);
  await page.keyboard.type('average true');
  await expect(items(page)).toHaveCount(1);
  await page.keyboard.press('Enter');
  await expect(page.getByRole('menu')).toHaveCount(0);
  await expect(rows(page).filter({ hasText: 'ATR 14' })).toContainText(/\d\.\d/, { timeout: 20_000 });
  await expect(menuButton(page)).toBeFocused();
  expect(problems).toEqual([]);
});

// In parts: with one more on the chart each time, all of them took over a minute on a busy machine. What is typed is a name or
// another one that traders use.
for (const others of [
  { Ichimoku: 'Ichimoku', Supertrend: 'Supertrend', 'Parabolic SAR': 'SAR', ADX: 'ADX', 'Keltner Channels': 'KC' },
  { 'Donchian Channels': 'DC', CCI: 'CCI', 'Williams %R': 'Williams %R', OBV: 'OBV', MFI: 'MFI' },
  { 'floor pivots': 'Pivots', 'elder force': 'Force Index', ADL: 'A/D', stochrsi: 'Stoch RSI', awesome: 'AO' },
]) {
  test(`these have values too: ${Object.keys(others).join(', ')}`, async ({ page }) => {
    const problems = await openExample(page);
    for (const [name, short] of Object.entries(others)) {
      await menuButton(page).click();
      await search(page).fill(name);
      await page.keyboard.press('Enter');
      await expect(rows(page).filter({ hasText: new RegExp(`^${short}[ \\d-]`) })).toContainText(/\d/, {
        timeout: 20_000,
      });
    }
    expect(problems).toEqual([]);
  });
}

test('the arrows go from the field into the list, and a letter goes back', async ({ page }) => {
  await openExample(page);
  await menuButton(page).press('Enter');
  await page.keyboard.type('ma');
  await expect(items(page)).toHaveCount(19);
  await page.keyboard.press('ArrowDown');
  await page.keyboard.press('ArrowDown');
  await expect(item(page, 'EMA')).toBeFocused();
  await page.keyboard.type('x');
  await expect(search(page)).toBeFocused();
  await expect(search(page)).toHaveValue('max');
  await expect(page.getByRole('status').filter({ hasText: 'No indicators found' })).toBeVisible();
  // Nothing to pick.
  await page.keyboard.press('Enter');
  await expect(search(page)).toBeFocused();
  await page.keyboard.press('Backspace');
  await expect(items(page)).toHaveCount(19);
  await page.keyboard.press('Escape');
  await expect(page.getByRole('menu')).toHaveCount(0);
  await expect(menuButton(page)).toBeFocused();
});

test('its own ones have a heading, the search finds them by other words, and a pick adds one', async ({ page }) => {
  const problems = await openExample(page);
  await menuButton(page).click();
  await expect(page.getByRole('group', { name: 'Acme' }).getByRole('menuitem')).toHaveText([/^Turns/, /^Acme Score/]);
  await search(page).fill('swing');
  // Two of ours have to do with swings, too.
  await expect(items(page)).toHaveCount(3);
  await expect(item(page, 'Turns')).toBeVisible();
  await search(page).fill('strength');
  await item(page, 'Acme Score').click();
  await expect(rows(page).filter({ hasText: 'Acme Score' })).toHaveCount(1);
  expect(problems).toEqual([]);
});

test.describe('on a phone', () => {
  test.use({ viewport: { width: 390, height: 700 }, hasTouch: true });

  test('the whole menu is in the page, scrolls under its field and opens no keyboard', async ({ page }) => {
    await openExample(page);
    await menuButton(page).tap();
    await expect(item(page, 'SMA')).toBeFocused();
    // Below this an iPhone zooms the page in.
    await expect(search(page)).toHaveCSS('font-size', '16px');
    const place = await page.evaluate(() => {
      const menu = document.querySelector('[role=menu]')!;
      const { left, right, bottom } = menu.parentElement!.getBoundingClientRect();
      return {
        fits: left >= 0 && right <= innerWidth && bottom <= innerHeight,
        scrolls: menu.scrollHeight > menu.clientHeight,
      };
    });
    expect(place).toEqual({ fits: true, scrolls: true });
    await item(page, 'Stochastic').scrollIntoViewIfNeeded();
    await expect(search(page)).toBeInViewport({ ratio: 1 });
    await search(page).tap();
    await search(page).fill('vwap');
    await item(page, 'VWAP').tap();
    await expect(rows(page).filter({ hasText: 'VWAP' })).toHaveCount(2);
  });
});
