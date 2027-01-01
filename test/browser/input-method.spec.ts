// Whoever writes Japanese or Chinese takes a word with Enter and gives it up with Escape. Neither is meant for the chart.
import { expect, test, type Locator, type Page } from '@playwright/test';
import type { SetsApi } from '../../src/indicators/sets.ts';
import { api, mountAlerts } from './alerts-setup.ts';
import { bar, button, fromMenu, inputs, mountDrawings } from './drawings-setup.ts';
import { dialog, mount, openSets, press } from './indicator-sets-setup.ts';
import { field as input, menuButton, mountIndicators, openForm } from './indicators-setup.ts';
import { drag } from './input-setup.ts';

/** As Chromium sends it, and as Safari does once the composition has ended. */
const takeWord = (field: Locator, key: 'Enter' | 'Escape') =>
  field.evaluate((input, key) => {
    for (const how of [{ isComposing: true }, { keyCode: 229 }]) {
      input.dispatchEvent(
        new KeyboardEvent('keydown', { key, bubbles: true, cancelable: true, composed: true, ...how }),
      );
    }
  }, key);
const message = (page: Page) => page.getByRole('textbox', { name: 'Message' });

test('the name of a set of indicators is not saved with a word of it, and its dialog stays', async ({ page }) => {
  await mount(page, { user: 'ann' });
  await openSets(page);
  await press(page, 'Save current indicators');
  const field = dialog(page).getByRole('textbox', { name: 'Name' });
  await field.fill('朝');
  await takeWord(field, 'Escape');
  await takeWord(field, 'Enter');
  await expect(field).toHaveValue('朝');
  const own = () =>
    page.evaluate(() => (window.api as unknown as { sets: SetsApi }).sets.now.available.filter((each) => !each.fixed));
  expect(await own()).toEqual([]);
  await field.press('Enter');
  await expect.poll(async () => (await own()).map(({ name }) => name)).toEqual(['朝']);
});

test('the message of an alert goes on after a word of it', async ({ page }) => {
  await mountAlerts(page, []);
  await api(page, (alerts) => alerts.create({ symbolId: 'AAPL', price: 103 }));
  await page.waitForTimeout(550);
  await message(page).fill('半分');
  await takeWord(message(page), 'Escape');
  await takeWord(message(page), 'Enter');
  await expect(message(page)).toHaveValue('半分');
  expect(await page.evaluate(() => window.server.alerts)).toEqual([]);
  await message(page).press('Enter');
  await expect.poll(() => page.evaluate(() => window.server.alerts.map(({ text }) => text))).toEqual(['半分']);
});

test('a word in the search of the indicators adds none', async ({ page }) => {
  // With all indicators the menu is long enough for a search.
  await page.goto('/examples/gallery/indicators/');
  await menuButton(page).click();
  const field = page.getByRole('textbox', { name: 'Search indicators' });
  await field.fill('average true');
  await takeWord(field, 'Enter');
  await expect(field).toHaveValue('average true');
  await field.press('Enter');
  await expect(field).toBeHidden();
  await expect(page.locator('[data-part=legend-row]').filter({ hasText: 'ATR 14' })).toHaveCount(1);
});

test('the settings of a drawing stay open after a word of its text', async ({ page }) => {
  await mountDrawings(page);
  await button(page).click();
  await drag(page, [300, 300], [500, 200]);
  await fromMenu(page, 'Settings');
  const field = page.locator('[data-part=drawing-form]').getByLabel('Text');
  await field.fill('支持');
  await takeWord(field, 'Escape');
  await expect(field).toHaveValue('支持');
  expect(await inputs(page)).toMatchObject({ text: '支持' });
  await field.press('Escape');
  await expect(field).toBeHidden();
  await expect(bar(page)).toBeVisible();
});

test('the colors stay open after a word in the field of the code', async ({ page }) => {
  await mountIndicators(page, [{ id: 'sma', inputs: { color: '#3b82f6' } }]);
  await openForm(page, 'SMA 20');
  await input(page, 'Color').click();
  const code = page.getByRole('textbox', { name: 'Color code' });
  const color = () => page.evaluate(() => window.api.active[0]!.inputs.color);
  await code.fill('0F8');
  await takeWord(code, 'Enter');
  await expect(code).toHaveValue('0F8');
  expect(await color()).toBe('#3b82f6');
  await code.press('Enter');
  await expect(code).toBeHidden();
  expect(await color()).toBe('#00ff88');
});
