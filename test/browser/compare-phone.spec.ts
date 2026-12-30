// Compared symbols on a phone, and what a trader took away comes back.
import { expect, test, type Page } from '@playwright/test';
import { moreList, nextFrame, openList, recordTexts } from './chart-setup.ts';
import { active, add, button, field, mount, news, option, rows } from './compare-setup.ts';
import { giveFinger } from './finger-setup.ts';

const TWO = { initial: [{ symbol: 'SPX' }, { symbol: 'NDX' }] };
/** What can be read in the line of the rows. */
const line = (page: Page) =>
  page
    .locator('[data-part=legend-line]')
    .evaluate((line) =>
      [...line.querySelectorAll<HTMLElement>('span')]
        .filter((each) => !each.childElementCount && each.offsetWidth)
        .map(({ textContent }) => textContent),
    );

test.describe('with a finger at 390 px', () => {
  test.use({ hasTouch: true, viewport: { width: 390, height: 700 } });
  test.beforeEach(({ page, browserName }) => giveFinger(page, browserName));

  test('a pick closes the field, which lies over the other controls. So does a removal', async ({ page }) => {
    await mount(page, { width: 390 });
    await button(page).tap();
    await field(page).fill('sp');
    await option(page, /Index SPX/).tap();
    await expect(field(page)).toHaveCount(0);
    await expect(button(page)).toBeVisible();
    await expect(news(page)).toHaveText('SPX added');
    await button(page).tap();
    await option(page, 'Remove SPX').tap();
    await expect(field(page)).toHaveCount(0);
    expect(await active(page)).toEqual([]);
  });

  test('two symbols: at 390 px both percentages are in the line, their prices only in the list', async ({ page }) => {
    await mount(page, { width: 390, options: TWO });
    await expect.poll(() => rows(page)).toHaveLength(2);
    await nextFrame(page);
    expect(await line(page)).toEqual(['SPX', '+6.00%', 'NDX', '+30.00%']);
    await expect(page.locator('body > div')).toHaveScreenshot('compare-phone.png', { threshold: 0.05 });
    await openList(page);
    await expect(moreList(page)).toContainText('53.00');
    await expect(moreList(page)).toContainText('13.00');
  });
});

test('one symbol, or room for all: the prices are in the line', async ({ page }) => {
  await mount(page, { options: TWO });
  await expect.poll(() => rows(page)).toHaveLength(2);
  await nextFrame(page);
  expect(await line(page)).toEqual(['SPX', '+6.00%', '53.00', 'NDX', '+30.00%', '13.00']);
  await page.evaluate(() => (window.chart.box.style.width = '320px'));
  await expect.poll(() => line(page)).not.toContain('53.00');
  await page.evaluate(() => (window.chart.box.style.width = '800px'));
  await expect.poll(() => line(page)).toContain('53.00');
});

test('a narrow row and a keyboard: after a pick the focus is on the button', async ({ page }) => {
  await mount(page, { width: 390 });
  await button(page).click();
  await page.keyboard.type('sp');
  await option(page, /Index SPX/).waitFor();
  await page.keyboard.press('ArrowDown');
  await page.keyboard.press('Enter');
  await expect(button(page)).toBeFocused();
  expect(await active(page)).toEqual(['SPX']);
});

test('a removal can be taken back: the same place, color and key', async ({ page }) => {
  await mount(page, { options: TWO });
  await expect.poll(() => rows(page)).toHaveLength(2);
  const items = () =>
    page.evaluate(() =>
      JSON.stringify((window.chart.chart.modules as unknown as { compare: { active: object[] } }).compare.active),
    );
  const before = await items();
  await button(page).click();
  await option(page, 'Remove SPX').click();
  await expect(page.locator('[data-part=legend-row]', { hasText: 'SPX removed' })).toBeVisible();
  await page.getByRole('button', { name: 'Undo' }).click();
  await expect.poll(items).toBe(before);
  await expect(news(page)).toHaveText('SPX added');
  await expect(page.getByRole('button', { name: 'Undo' })).toHaveCount(0);
  await expect.poll(() => rows(page)).toHaveLength(2);
  // Another change ends it.
  await button(page).click();
  await option(page, 'Remove SPX').click();
  await page.keyboard.press('Escape');
  await add(page, 'sp');
  await expect(page.getByRole('button', { name: 'Undo' })).toHaveCount(0);
});

test('the names of the symbols stand beside the tags', async ({ page }) => {
  await recordTexts(page);
  await mount(page, { options: { initial: [{ symbol: 'SPX' }] } });
  const texts = () =>
    page.evaluate(() => (window as unknown as { texts: { text: string }[] }).texts.map(({ text }) => text));
  await expect.poll(texts).toEqual(expect.arrayContaining(['SPX', '+6.00%']));
  await add(page, 'nd');
  await expect.poll(texts).toEqual(expect.arrayContaining(['SPX', '+6.00%', 'NDX', '+30.00%']));
});
