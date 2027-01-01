// The page examples/scripts.html, with its live made-up prices and the real sandbox.
import { expect, test, type Page } from '@playwright/test';
import { item, menuButton } from './indicators-setup.ts';

const PHONE = { width: 390, height: 844 };

async function open(page: Page): Promise<string[]> {
  const errors: string[] = [];
  page.on('pageerror', (error) => void errors.push(String(error)));
  await page.goto('/examples/scripts.html');
  return errors;
}

const row = (page: Page, name: string) => page.locator('[data-part=legend-row]').filter({ hasText: name });
const log = (page: Page, list: 'support' | 'wrong') => page.locator(`#${list} li`);

async function add(page: Page, name: string): Promise<void> {
  await menuButton(page).click();
  await item(page, name).click();
}

test('two averages with live prices, and nothing is asked for outside of the page', async ({ page }) => {
  const outside: string[] = [];
  page.on('request', (request) => {
    if (new URL(request.url()).protocol.startsWith('http') && new URL(request.url()).hostname !== 'localhost') {
      outside.push(request.url());
    }
  });
  const errors = await open(page);
  const averages = row(page, 'Two averages');
  await expect(averages).toHaveText(/^Two averages 10 30\D*\d+\.\d\d\D*\d+\.\d\d(, late)?$/, { timeout: 20_000 }); // on a busy machine
  const first = await averages.textContent();
  await expect(averages).not.toHaveText(first!);
  await page.getByRole('button', { name: 'Stop the prices' }).click();
  // The run for the last price can still be on its way, on a busy machine longer than a moment.
  await expect(async () => {
    const last = (await averages.textContent())!;
    expect(last).not.toContain('late');
    await page.waitForTimeout(700);
    expect(await averages.textContent()).toBe(last);
  }).toPass();
  expect([outside, errors]).toEqual([[], []]);
});

test('an endless loop is stopped, and the prices go on', async ({ page }) => {
  await open(page);
  await add(page, 'Endless loop');
  // Three of these at once take three cores, and the Worker has to start first.
  await expect(row(page, 'Endless loop')).toContainText('stopped, too slow', { timeout: 20_000 });
  // Not the row of a script: on a busy machine that can say "too slow for every price".
  const average = row(page, 'SMA 20');
  const now = await average.textContent();
  await expect(average).not.toHaveText(now!);
  await expect(row(page, 'Endless loop')).toContainText('stopped, too slow');
  await expect(log(page, 'support')).toHaveText([/script:endless: stopped, too slow$/]);
});

test('a mistake says its line, and your support hears of it once', async ({ page }) => {
  await open(page);
  await add(page, 'A mistake in line 8');
  await expect(row(page, 'A mistake')).toContainText('line 8: ema() needs a number, for example bar.close');
  await page.waitForTimeout(1500);
  await expect(log(page, 'support')).toHaveText([/script:mistake, line 8: ema\(\) needs a number/]);
});

test('20 ways out are tried, and none is open', async ({ page }) => {
  await open(page);
  await add(page, 'Ways out');
  await expect(row(page, 'Ways out')).toHaveText(/script by Anna\s*20(, late)?\s*0(, late)?$/, { timeout: 20_000 }); // the test beside it takes three cores
});

test('"Block" and "Allow"', async ({ page }) => {
  await open(page);
  const averages = row(page, 'Two averages');
  await expect(averages).toHaveText(/\d\.\d\d(, late)?$/, { timeout: 20_000 });
  await page.getByRole('button', { name: 'Block Two averages' }).click();
  await expect(averages).toHaveText(/stopped by your broker$/);
  await page.getByRole('button', { name: 'Allow Two averages' }).click();
  await expect(averages).toHaveText(/\d\.\d\d(, late)?$/, { timeout: 20_000 });
});

test('without the sandbox the row says so, and the page why', async ({ page }) => {
  await open(page);
  await page.getByRole('button', { name: 'Take the sandbox away' }).click();
  // After 10 s that count, and on a busy machine not all do.
  await expect(row(page, 'Two averages')).toContainText('scripts are not available', { timeout: 30_000 });
  await expect(row(page, 'SMA 20')).toHaveText(/\d\.\d\d$/);
  await expect(log(page, 'wrong').first()).toContainText('nothing came from the sandbox');
  await page.getByRole('button', { name: 'Take the sandbox away' }).click();
  await expect(row(page, 'Two averages')).toHaveText(/\d\.\d\d(, late)?$/, { timeout: 20_000 });
});

test('on a phone, light and in Polish: nothing is wider than the page', async ({ page }) => {
  await page.setViewportSize(PHONE);
  const errors = await open(page);
  await page.getByLabel('Theme').selectOption('light');
  await page.getByLabel('Language').selectOption('pl');
  await add(page, 'Ways out');
  await expect(row(page, 'Ways out')).toContainText('skrypt, autor: Anna');
  await page
    .locator('details')
    .first()
    .evaluate((details: HTMLDetailsElement) => void (details.open = true));
  expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBe(PHONE.width);
  expect(errors).toEqual([]);
});
