// The page examples/server-study.html, with its live made-up prices and a study whose values come later.
import { expect, test, type Page } from '@playwright/test';
import { button, item, menuButton } from './indicators-setup.ts';

const NUMBER = /\d\.\d\d(, late|at the last close)$/;

async function open(page: Page): Promise<string[]> {
  const wrong: string[] = [];
  page.on('pageerror', (error) => void wrong.push(String(error)));
  page.on('request', (request) => {
    if (new URL(request.url()).hostname !== 'localhost') {
      wrong.push(request.url());
    }
  });
  await page.goto('/examples/server-study.html');
  return wrong;
}
const rows = (page: Page) => page.locator('[data-part=legend-row]').filter({ hasText: 'Order flow' });
const asked = (page: Page) => page.locator('#asked');
const answers = (page: Page, how: string) => page.getByLabel('The server').selectOption(how);

test('both rows have the numbers of the last close, and what is unknown stays saved', async ({ page }) => {
  const wrong = await open(page);
  // The first frames of WebKit in a container that is short of processor time can take more than 5 s.
  await expect(rows(page)).toHaveText([NUMBER, NUMBER], { timeout: 15_000 });
  await expect(asked(page)).toContainText(/ACME 5s, length 50: 100[01] bars, 0 known/);
  await menuButton(page).click();
  await item(page, 'EMA').click();
  await expect(page.locator('#saved')).toHaveText(/"vwap".*"session":"us"[^]*"ema"/);
  expect(wrong).toEqual([]);
});

test('another symbol while an answer is on its way: it is not wanted any more', async ({ page }) => {
  await open(page);
  await expect(rows(page)).toHaveText([NUMBER, NUMBER], { timeout: 15_000 });
  // A bar that closes would ask again, and three late answers within 10 s are "too slow for every price" for good.
  await page.getByRole('button', { name: 'Stop the prices' }).click();
  await answers(page, 'never');
  await page.getByLabel('Symbol').selectOption('ZETA');
  await expect(asked(page)).toContainText('ZETA 5s');
  await expect(rows(page)).toHaveText([/calculating$/, /calculating$/]);
  await answers(page, 'at once');
  await page.getByLabel('Symbol').selectOption('ACME');
  await expect(asked(page)).toContainText('ZETA 5s, length 14: not wanted any more');
  await expect(rows(page)).toHaveText([NUMBER, NUMBER]);
});

test('a server that fails: the row says so, and "Try again" brings the numbers back', async ({ page }) => {
  await open(page);
  await answers(page, 'fails');
  await page.getByLabel('Symbol').selectOption('ZETA');
  await expect(rows(page)).toHaveText([/gave no usable answer$/, /gave no usable answer$/]);
  await expect(page.locator('#wrong')).toContainText('The made-up server has no answer today');
  // Pressed while the server still fails: once it answers, the chart asks again by itself and the button may be gone.
  await button(page, 'Try again: Order flow 14').click();
  await expect(asked(page)).toContainText('"Try again"');
  await answers(page, 'at once');
  await expect(rows(page).first()).toHaveText(NUMBER);
});

test('nonsense shows no number', async ({ page }) => {
  await open(page);
  await answers(page, 'nonsense');
  await page.getByLabel('Symbol').selectOption('ZETA');
  await expect(rows(page)).toHaveText([/gave no usable answer$/, /gave no usable answer$/]);
  await expect(page.locator('#wrong li').first()).toContainText('module-error');
});

test('with every price, and then no answer: a dash', async ({ page }) => {
  await open(page);
  await page.getByLabel('It is asked').selectOption('price');
  await expect(rows(page).first()).toHaveText(/\d\.\d\d(, late)?$/);
  await answers(page, 'never');
  await expect(rows(page).first()).toHaveText(/^Order flow 14–/);
});

test('on a phone, light and in Polish: nothing is wider than the page', async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 844 });
  const wrong = await open(page);
  await page.getByLabel('Theme').selectOption('light');
  await page.getByLabel('Language').selectOption('pl');
  await expect(rows(page).first()).toContainText('na ostatnim zamknięciu');
  expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBe(390);
  expect(wrong).toEqual([]);
});
