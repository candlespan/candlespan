// The menu of a compared symbol: its color and its pane.
import { expect, test, type Page } from '@playwright/test';
import type { CompareApi } from '../../src/compare.ts';
import { nextFrame, openList, overRow } from './chart-setup.ts';
import { pickColor } from './choose.ts';
import { button, errors, labels, mount, option, rows } from './compare-setup.ts';
import { giveFinger } from './finger-setup.ts';

const SPX = { options: { initial: [{ symbol: 'SPX' }] } };
const dialog = (page: Page, name = 'SPX') => page.getByRole('dialog', { name, exact: true });
const settings = (page: Page, name = 'Settings of SPX') => page.getByRole('button', { name });
const place = (page: Page, name: string | RegExp) => dialog(page).getByRole('button', { name });
const first = (page: Page) =>
  page.evaluate(() => {
    const { pane, color, key } = (window.chart.chart.modules as unknown as { compare: CompareApi }).compare.active[0]!;
    return { pane, color, key };
  });

async function openMenu(page: Page): Promise<void> {
  await settings(page).focus();
  await page.keyboard.press('Enter');
  await expect(dialog(page)).toBeVisible();
}

test('with the keyboard into a pane of its own and back: the focus stays on the button', async ({
  page,
  browserName,
}) => {
  await mount(page, SPX);
  await expect.poll(() => rows(page)).toEqual(['SPX +6.00% 53.00']);
  const before = await first(page);
  await openMenu(page);
  await expect(place(page, 'In percent with ACME')).toHaveAttribute('aria-pressed', 'true');
  await expect(page.locator('body > div')).toHaveScreenshot('compare-menu.png', { threshold: 0.05, timeout: 15_000 });
  const tab = browserName === 'webkit' ? 'Alt+Tab' : 'Tab';
  await page.keyboard.press(tab);
  await page.keyboard.press(tab);
  await expect(place(page, 'In a pane of its own')).toBeFocused();
  await page.keyboard.press('Enter');
  await expect(dialog(page)).toHaveCount(0);
  await expect.poll(() => rows(page)).toEqual(['SPX 53.00']);
  expect([await labels(page), await first(page)]).toEqual(['price', { ...before, pane: 'own' }]);
  await expect(settings(page)).toBeFocused();
  await page.keyboard.press('Enter');
  await place(page, 'In percent with ACME').click();
  await expect.poll(() => rows(page)).toEqual(['SPX +6.00% 53.00']);
  expect(await first(page)).toEqual(before);
  expect(await errors(page)).toEqual([]);
});

test('a color is on the chart at once', async ({ page }) => {
  await mount(page, SPX);
  await expect.poll(() => rows(page)).toHaveLength(1);
  await openMenu(page);
  await pickColor(page.getByRole('button', { name: /^Color: / }), '#ff8800');
  await expect.poll(async () => (await first(page)).color).toBe('#ff8800');
  await nextFrame(page);
  // In front of the name, and not the text.
  const marks = () =>
    page
      .locator('[data-part=legend-row] span')
      .evaluateAll((all) => all.map((each) => getComputedStyle(each).backgroundImage).join());
  await expect.poll(marks).toContain('rgb(255, 136, 0)');
  await expect(dialog(page)).toBeVisible();
  await page.keyboard.press('Escape');
  await expect(settings(page)).toBeFocused();
});

test('a second press on the button closes it, and a press on the chart too', async ({ page }) => {
  await mount(page, SPX);
  await expect.poll(() => rows(page)).toHaveLength(1);
  await overRow(page, 'SPX');
  await settings(page).click();
  await expect(dialog(page)).toBeVisible();
  await settings(page).click();
  await expect(dialog(page)).toHaveCount(0);
  await settings(page).click();
  await expect(dialog(page)).toBeVisible();
  await page.mouse.click(300, 300);
  await expect(dialog(page)).toHaveCount(0);
});

test('in both panes: the other place is taken, and each can be removed', async ({ page }) => {
  await mount(page, { options: { initial: [{ symbol: 'SPX' }, { symbol: 'SPX', pane: 'own' }] } });
  await expect.poll(() => rows(page)).toEqual(['SPX +6.00% 53.00', 'SPX 53.00']);
  await settings(page).first().focus();
  await page.keyboard.press('Enter');
  await expect(place(page, 'In a pane of its own: SPX is there already')).toHaveAttribute('aria-disabled', 'true');
  await page.keyboard.press('Escape');
  await button(page).click();
  await expect(page.getByRole('option')).toHaveText(['Remove SPX', 'Remove SPX from its own pane']);
  await option(page, 'Remove SPX from its own pane').click();
  await expect.poll(async () => (await rows(page)).slice(0, 1)).toEqual(['SPX +6.00% 53.00']);
});

test('the page removes the symbol while its menu is open: the chart has the focus', async ({ page }) => {
  await mount(page, SPX);
  await expect.poll(() => rows(page)).toHaveLength(1);
  await openMenu(page);
  await page.evaluate(() => {
    const { compare } = window.chart.chart.modules as unknown as { compare: CompareApi };
    compare.remove(compare.active[0]!);
  });
  await expect(dialog(page)).toHaveCount(0);
  await expect(page.locator('[aria-roledescription=chart]')).toBeFocused();
});

test('a pane of its own that is too low for a row: what is wrong stands in the main one', async ({ page }) => {
  await mount(page, { options: { initial: [{ symbol: 'SPX', pane: 'own' }] }, chart: { panes: { height: 0.04 } } });
  await expect.poll(() => page.evaluate(() => window.feed.live.get('SPX')?.length)).toBe(1);
  await nextFrame(page);
  await expect(page.locator('[data-part=legend-row]', { hasText: 'SPX' })).toBeHidden();
  await page.evaluate(() => window.feed.live.get('SPX')!.at(-1)!.onDisconnect());
  await expect(page.locator('[data-part=legend-row]', { hasText: 'SPX' })).toBeVisible();
  await expect.poll(() => rows(page)).toEqual(['SPX 53.00 | Not live']);
});

test('a chart without a legend still says why a line is not there', async ({ page }) => {
  await mount(page, { ...SPX, chart: { legend: false } });
  await expect.poll(() => labels(page)).toBe('percent');
  await nextFrame(page);
  await expect.poll(() => rows(page)).toEqual([]);
  await page.evaluate(() => {
    const { compare } = window.chart.chart.modules as unknown as { compare: CompareApi };
    window.feed.answers = () => new Promise(() => {});
    compare.add({ symbol: 'NDX' });
  });
  await expect.poll(() => rows(page)).toEqual(['NDX | Loading']);
});

test.describe('with a finger at 390 px', () => {
  test.use({ hasTouch: true, viewport: { width: 390, height: 700 } });
  test.beforeEach(({ page, browserName }) => giveFinger(page, browserName));

  test('from the list of the rows, in Polish', async ({ page }) => {
    await mount(page, { ...SPX, width: 390, polish: true });
    await expect.poll(() => rows(page)).toHaveLength(1);
    await openList(page);
    await page
      .getByRole('dialog', { name: /Na wykresie/ })
      .getByRole('button', { name: 'Ustawienia SPX' })
      .tap();
    const own = place(page, 'W osobnym panelu');
    await expect(own).toBeVisible();
    expect((await own.boundingBox())!.height).toBeGreaterThanOrEqual(44);
    await own.tap();
    await expect.poll(() => rows(page)).toEqual(['SPX 53,00']);
  });
});
