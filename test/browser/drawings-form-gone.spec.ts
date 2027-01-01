// A drawing can go while its form is open: by the button beside it, by undo or by the page.
import { expect, test, type Page } from '@playwright/test';
import type { DrawingsApi } from '../../src/drawings.ts';
import { bar, button, fromMenu, lines, mountDrawings } from './drawings-setup.ts';
import { drag } from './input-setup.ts';
import { errors } from './modules-setup.ts';

const form = (page: Page) => page.locator('[data-part=drawing-form]');
const byPage = (page: Page, name: 'undo' | 'removeAll') =>
  page.evaluate((name) => (window.chart.chart.modules as unknown as { drawings: DrawingsApi }).drawings[name](), name);

for (const [how, takeAway] of [
  ['Delete in its bar', (page) => bar(page).getByRole('button', { name: 'Delete' }).click()],
  ['Ctrl+Z', (page) => page.keyboard.press('Control+z')],
  ['an undo of the page', (page) => byPage(page, 'undo')],
  [
    'an undo in the middle of typing a price',
    async (page) => {
      await form(page).getByLabel('Price').first().fill('99');
      await byPage(page, 'undo');
    },
  ],
  ['"remove all" of the page', (page) => byPage(page, 'removeAll')],
] as const satisfies readonly (readonly [string, (page: Page) => Promise<void>])[]) {
  test(`${how} takes a drawing away and closes its form, and the drawings go on`, async ({ page }) => {
    const thrown: Error[] = [];
    page.on('pageerror', (error) => thrown.push(error));
    await mountDrawings(page);
    await button(page).click();
    await drag(page, [300, 300], [500, 200]);
    await fromMenu(page, 'Settings');
    await form(page).getByRole('button', { name: 'Close' }).focus();
    await takeAway(page);
    await expect(form(page)).toBeHidden();
    await expect(bar(page)).toBeHidden();
    if (how !== 'Delete in its bar') {
      await expect(page.locator('[aria-roledescription=chart]')).toBeFocused();
    }
    expect([await lines(page), await errors(page), thrown]).toEqual([[], [], []]);
    await button(page).click();
    await drag(page, [300, 300], [500, 200]);
    expect(await lines(page)).toHaveLength(1);
  });
}
