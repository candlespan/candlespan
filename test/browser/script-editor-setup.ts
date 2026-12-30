import { expect, type Page } from '@playwright/test';

/** The first one builds Monaco, on a busy machine. */
export const SLOW = { timeout: 40_000 };

export const panel = (page: Page) => page.locator('[data-part=script-editor]');
export const monaco = (page: Page) => page.frameLocator('[data-part=monaco]');
export const row = (page: Page, name: string) => page.locator('[data-part=legend-row]').filter({ hasText: name });
/** The plain text field. */
export const field = (page: Page) => panel(page).getByRole('textbox');
export const press = (page: Page, name: string) => panel(page).getByRole('button', { name, exact: true }).click();
/** A word of the text in Monaco. */
export const word = (page: Page, text: string) =>
  monaco(page).locator('.view-line span').getByText(text, { exact: true }).last();

/** Ctrl, or Cmd where the browser says that it runs on a Mac. Not where it really runs: Monaco goes by the name too. */
export async function shortcut(page: Page, keys: string): Promise<void> {
  const isMac = await page.evaluate(() => navigator.userAgent.includes('Mac'));
  await page.keyboard.press(`${isMac ? 'Meta' : 'Control'}+${keys}`);
}

/**
 * Types over a word. Not by a double click: Monaco takes two clicks that are 400 ms apart, as on a busy machine, for single
 * ones, and what is typed lands in the middle of the word.
 */
export async function change(page: Page, from: string, to: string): Promise<void> {
  await word(page, from).click();
  await shortcut(page, 'd'); // selects the word around the caret
  await page.keyboard.type(to);
}

export async function open(page: Page): Promise<void> {
  await page.goto('/examples/scripts.html');
  await expect(row(page, 'Two averages')).toHaveText(/\d\.\d\d(, late)?$/, { timeout: 20_000 });
}

export async function openMonaco(page: Page, button = 'New script'): Promise<void> {
  await page.getByRole('button', { name: button, exact: true }).click();
  await expect(page.locator('[data-part=monaco]')).toBeVisible(SLOW);
  await expect(monaco(page).locator('.view-lines')).toContainText('export', SLOW);
}
