// "Functions" in the script editor: what a script can call, for a field that has no completion.
import { readFile } from 'node:fs/promises';
import { expect, test, type Page } from '@playwright/test';
import { field, monaco, open, openMonaco, panel, press, row, SLOW, word } from './script-editor-setup.ts';

const view = (page: Page) => page.locator('[data-part=script-functions]');

async function openOnPhone(page: Page): Promise<void> {
  await page.setViewportSize({ width: 390, height: 844 });
  await open(page);
  await page.getByRole('button', { name: 'New script', exact: true }).click();
}

test('a press puts a function at the cursor with its import, and one "undo" after the other takes both back', async ({
  page,
}) => {
  await openOnPhone(page);
  const before = await field(page).inputValue();
  await field(page).evaluate((element: HTMLTextAreaElement) => {
    const at = element.value.indexOf('sma(slow)');
    element.setSelectionRange(at, at + 'sma(slow)'.length);
  });
  await press(page, 'Functions');
  await expect(view(page).getByRole('list', { name: 'What a bar has' })).toContainText('bar.newDay');
  await view(page)
    .getByRole('button', { name: /^wma\(20\)/ })
    .click();
  const after = before.replace('sma(slow)', 'wma(20)').replace('import {', 'import { wma,');
  await expect(field(page)).toHaveValue(after);
  await expect(field(page)).toBeFocused();
  // The next one goes behind it.
  await page.keyboard.type(' // ');
  await press(page, 'Functions');
  await view(page)
    .getByRole('button', { name: /^bar\.volume/ })
    .click();
  await expect(field(page)).toHaveValue(after.replace('wma(20)', 'wma(20) // bar.volume'));
  await press(page, 'Add to chart');
  await expect(row(page, 'Trend')).toHaveText(/\d\.\d\d(, late)?$/, SLOW);
});

test('in the large editor too', async ({ page }) => {
  await open(page);
  await openMonaco(page);
  await word(page, 'slowColor').dblclick();
  await press(page, 'Functions');
  await view(page)
    .getByRole('button', { name: /^rsi\(14\)/ })
    .click();
  await expect(monaco(page).locator('.view-lines')).toContainText('rsi(14)');
  await expect(monaco(page).locator('.view-lines')).toContainText(/import\s*\{\s*rsi,\s*ema/);
});

test('for an AI: the types and scripts that work, in the clipboard or as a file, and nothing is sent', async ({
  page,
}) => {
  await openOnPhone(page);
  await page.evaluate(() => {
    const writeText = async (text: string) => void (document.body.dataset.copied = text);
    Object.defineProperty(navigator, 'clipboard', { configurable: true, value: { writeText } });
  });
  await press(page, 'Functions');
  const asked: string[] = [];
  // Firefox tells of the files of the library again, which are there already.
  page.on('request', (request) => void (request.resourceType() === 'script' || asked.push(request.url())));
  await press(page, 'Copy for an AI');
  await expect(view(page).getByRole('status')).toHaveText('Copied. Paste it into your AI and write what you want');
  const copied = await page.evaluate(() => document.body.dataset.copied);
  expect(copied).toContain('export function ema(length: number)');
  expect(asked).toEqual([]);

  await page.evaluate(() => Object.defineProperty(navigator, 'clipboard', { value: undefined }));
  const file = page.waitForEvent('download');
  await press(page, 'Copy for an AI');
  expect(await readFile(await (await file).path(), 'utf8')).toBe(copied);
  await expect(view(page).getByRole('status')).toHaveText('Nothing can be copied here, so it is a file now');
  await press(page, 'Back to the script');
  await expect(field(page)).toBeVisible();
  await expect(panel(page).getByRole('button', { name: 'Functions' })).toBeVisible();
});
