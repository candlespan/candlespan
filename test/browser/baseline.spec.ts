// The baseline: a line in two colors around a price that the trader gives in a small form.
import { expect, test, type Page } from '@playwright/test';
import { dark } from '../../src/default-theme.ts';
import type { ChartTypeOptions } from '../../src/chart-types.ts';
import type { Bar } from '../../src/types.ts';
import { colored, nextFrame, openList } from './chart-setup.ts';
import { mountTypes, shownType, typeButton, type TypesSetup } from './chart-types-setup.ts';
import { chartRoot, isInside, setLook } from './indicators-setup.ts';
import { item, menu } from './menu-setup.ts';
import { errors } from './modules-setup.ts';

const form = (page: Page) => page.getByRole('dialog', { name: /^(Baseline at|Linia bazowa przy cenie)$/ });
const price = (page: Page) => form(page).getByRole('textbox');
const row = (page: Page) => page.locator('[data-part=legend-row]', { hasText: /Baseline|Linia bazowa/ });
const saved = (page: Page) => page.evaluate(() => window.savedTypes);
const mountBaseline = (page: Page, setup: TypesSetup = {}) =>
  mountTypes(page, { available: ['candles', 'line', 'baseline'], ...setup });

/** What the field begins with, which is the last price. */
async function ask(page: Page, name = 'Baseline'): Promise<string> {
  await typeButton(page).click();
  await item(page, name).click();
  await expect(form(page)).toBeVisible();
  return price(page).inputValue();
}

test('it asks for a price first, and draws around it', async ({ page }) => {
  await mountBaseline(page);
  const last = await ask(page);
  await expect(price(page)).toBeFocused();
  expect(
    await page.evaluate(() => getSelection()!.toString() || (document.activeElement as HTMLInputElement).selectionEnd),
  ).toBeTruthy();
  await expect(page.locator('[data-part=legend]')).toContainText(`Close ${last}`);
  expect([await shownType(page), await saved(page)]).toEqual(['candles', []]);
  await expect(page.locator('body > div')).toHaveScreenshot('baseline-form.png', { threshold: 0.05 });
  await page.keyboard.press('Enter');
  await expect(form(page)).toHaveCount(0);
  await nextFrame(page);
  expect(await shownType(page)).toBe('baseline');
  await expect(row(page)).toContainText(`Baseline${last}`);
  await expect(typeButton(page)).toBeFocused();
  for (const color of [dark.up, dark.down]) {
    expect(await colored(page, color)).toBeGreaterThan(100);
  }
  await expect(page.locator('body > div')).toHaveScreenshot('baseline.png', { threshold: 0.05 });
  expect(await saved(page)).toMatchObject([{ id: 'baseline', level: { price: Number(last) } }]);
  expect(await errors(page)).toEqual([]);
});

test('a text that is no price says why, and Escape changes nothing', async ({ page }) => {
  await mountBaseline(page);
  await ask(page);
  await expect(form(page)).toContainText(/^Baseline atSetA price of .+, for example your entry$/);
  for (const [typed, reason] of [
    ['abc', 'Not a number'],
    ['1,234', 'Can be read as 1.234 or 1,234'],
    ['', 'Not a number'],
  ] as const) {
    await price(page).fill(typed);
    await page.keyboard.press('Enter');
    await expect(form(page)).toContainText(reason);
  }
  await page.keyboard.press('Escape');
  await expect(form(page)).toHaveCount(0);
  await expect(typeButton(page)).toBeFocused();
  expect([await shownType(page), await saved(page)]).toEqual(['candles', []]);
});

test('the button in its row asks again', async ({ page }) => {
  await mountBaseline(page);
  await ask(page);
  await price(page).fill('99,5');
  await page.keyboard.press('Enter');
  await expect(row(page)).toContainText('99.50');
  const settings = page.getByRole('button', { name: 'Price of Baseline' });
  await settings.focus();
  await page.keyboard.press('Enter');
  await expect(price(page)).toHaveValue('99.50');
  await price(page).fill('101');
  await page.keyboard.press('Enter');
  await expect(row(page)).toContainText('101.00');
  await expect(settings).toBeFocused();
});

test('another symbol: the form closes, the line is a plain one and its row says so, and the price comes back', async ({
  page,
}) => {
  await mountBaseline(page);
  await ask(page);
  await page.keyboard.press('Enter');
  const symbol = await page.evaluate(() => window.chart.chart.state.symbol);
  await ask(page);
  const to = (symbol: string) =>
    page.evaluate((symbol) => {
      const { chart, feed } = window.chart;
      // The same bars again: the prices of then have not changed.
      const { newest } = feed as unknown as { newest: Bar[] };
      Object.assign(feed, { info: { ...feed.info, name: symbol }, pages: [newest] });
      chart.update({ symbol });
    }, symbol);
  await to('OTHER');
  await expect(form(page)).toHaveCount(0);
  await expect(row(page)).toContainText('Baseline: no price for OTHER');
  await to(symbol);
  await expect(row(page)).toContainText(/Baseline\d/);
  expect(await saved(page)).toHaveLength(1);
});

test('the button goes while the form is open: the form too, and the chart has the focus', async ({ page }) => {
  await mountBaseline(page);
  await ask(page);
  await page.evaluate(() => window.typesApi.update({ controls: false } satisfies Partial<ChartTypeOptions>));
  await expect(form(page)).toHaveCount(0);
  await expect(chartRoot(page)).toBeFocused();
  // The code of the page still gives a price, and the row has no button that leads nowhere.
  await page.evaluate(() => window.typesApi.use('baseline', { level: 100 }));
  await expect(row(page)).toContainText('100.00');
  await expect(page.getByRole('button', { name: 'Price of Baseline' })).toHaveCount(0);
});

test('alone it has a button, because it needs a price', async ({ page }) => {
  await mountBaseline(page, { available: ['baseline'] });
  await expect(row(page)).toContainText('Baseline: no price for');
  await ask(page);
  await page.keyboard.press('Enter');
  await expect(row(page)).toContainText(/Baseline\d/);
});

test.describe('with a finger at 390 px, in Polish', () => {
  test.use({ hasTouch: true, viewport: { width: 406, height: 700 } });

  test('the form is inside of the chart, large enough, and a decimal comma is read', async ({ page }) => {
    await mountBaseline(page, { width: 390, polish: true });
    await typeButton(page).tap();
    await item(page, 'Linia bazowa').tap();
    await expect(menu(page)).toHaveCount(0);
    expect(await isInside(page, 'dialog')).toBe(true);
    for (const part of [price(page), form(page).getByRole('button', { name: 'Ustaw' })]) {
      expect((await part.boundingBox())!.height).toBeGreaterThanOrEqual(44);
    }
    await price(page).fill('99,5');
    await expect(page.locator('body > div')).toHaveScreenshot('baseline-phone.png', { threshold: 0.05 });
    await form(page).getByRole('button', { name: 'Ustaw' }).tap();
    await expect(row(page)).toContainText('99,50');
    await setLook(page, { polish: false });
    await openList(page);
    await page.getByRole('button', { name: 'Price of Baseline' }).tap();
    await expect(price(page)).toHaveValue('99.50');
  });
});
