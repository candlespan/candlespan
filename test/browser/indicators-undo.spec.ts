// The row after a removal, its "Undo", and "Default" in the menu.
import { expect, test, type Page } from '@playwright/test';
import { more, moreList, nextFrame, openList, pressAt } from './chart-setup.ts';
import {
  button,
  chartRoot,
  field,
  form,
  item,
  menuButton,
  mountIndicators,
  names,
  openForm,
} from './indicators-setup.ts';
import { picture } from './modules-setup.ts';

const OWN = [{ id: 'sma' }, { id: 'rsi', inputs: { length: 7, color: '#ff0000' } }, { id: 'macd' }];

const active = (page: Page) => page.evaluate(() => JSON.stringify(window.api.active));
const undo = (page: Page) => button(page, 'Undo');
const items = (page: Page) =>
  page
    .getByRole('menuitem')
    .evaluateAll((all) => all.map((each) => each.firstElementChild?.firstElementChild?.textContent));

/** Keeps what the live regions of the chart say from now on. */
const listen = (page: Page) =>
  page.evaluate(() => {
    const heard: string[] = [];
    Object.assign(window, { heard });
    for (const region of window.chart.box.querySelectorAll('[aria-live]')) {
      const hear = () => region.textContent!.replace(/Retry$/, '') && heard.push(region.textContent!);
      new MutationObserver(hear).observe(region, { childList: true, characterData: true, subtree: true });
    }
  });
const heard = (page: Page) => page.evaluate(() => (window as unknown as { heard: string[] }).heard.splice(0));

test('with the mouse: "Remove RSI 7", then "Undo", and all is as before', async ({ page }) => {
  await mountIndicators(page, OWN);
  const before = [await active(page), await picture(page)];
  // The text itself lets the pointer through to the chart.
  const row = (await page.getByText('RSI 7', { exact: true }).boundingBox())!;
  await page.mouse.move(row.x + 5, row.y + 5);
  await button(page, 'Remove RSI 7').click();
  expect(await names(page)).toEqual(['SMA 20', 'RSI 7 removed', 'MACD 12 26 9']);
  await page.mouse.move(600, 450);
  // Nobody looks for a way back under the mouse.
  expect(await undo(page).evaluate((each) => getComputedStyle(each.parentElement!).opacity)).toBe('1');
  await undo(page).click();
  await page.mouse.move(600, 5);
  expect(await names(page)).toEqual(['SMA 20', 'RSI 7', 'MACD 12 26 9']);
  expect([await active(page), await picture(page)]).toEqual(before);
});

test.describe('touch', () => {
  test.use({ hasTouch: true });

  test('with a finger, and a double tap on Remove does not undo', async ({ page }) => {
    await mountIndicators(page, [{ id: 'rsi' }], { width: 390 });
    const { x, y } = (await button(page, 'Remove RSI 14').boundingBox())!;
    await pressAt(page, 10_000);
    await page.touchscreen.tap(x + 12, y + 12);
    await pressAt(page, 10_200);
    await page.touchscreen.tap(x + 12, y + 12);
    expect(await names(page)).toEqual(['RSI 14 removed']);
    await pressAt(page, 11_000);
    expect((await undo(page).boundingBox())!.height).toBe(32);
    await undo(page).tap();
    expect(await names(page)).toEqual(['RSI 14']);
  });
});

test('with the keyboard alone', async ({ page, browserName }) => {
  await mountIndicators(page, [{ id: 'rsi' }]);
  await button(page, 'Remove RSI 14').focus();
  await page.keyboard.press('Enter');
  await expect(chartRoot(page)).toBeFocused();
  await page.keyboard.press(browserName === 'webkit' ? 'Alt+Tab' : 'Tab');
  await expect(undo(page)).toBeFocused();
  await page.keyboard.press('Enter');
  expect(await names(page)).toEqual(['RSI 14']);
  await expect(chartRoot(page)).toBeFocused();
});

test('the next change takes the row away, and a new price does not', async ({ page }) => {
  await mountIndicators(page, OWN);
  const remove = () => page.evaluate(() => window.api.remove(window.api.active.at(-1)!));
  await remove();
  await page.evaluate(() => window.chart.feed.emit(window.harness.generateBars(120, { step: 86_400_000 }).at(-1)!));
  await nextFrame(page);
  await expect(undo(page)).toBeVisible();
  await menuButton(page).click();
  await item(page, 'EMA').click();
  await expect(undo(page)).toHaveCount(0);
  await remove();
  await openForm(page, 'SMA 20');
  await expect(undo(page)).toBeVisible();
  await field(page, 'Length').fill('5');
  await expect(undo(page)).toHaveCount(0);
});

test('it goes by itself after a while, but not while the focus or the mouse is on it', async ({ page }) => {
  test.slow();
  await mountIndicators(page, [{ id: 'rsi' }]);
  await page.evaluate(() => window.api.remove(window.api.active[0]!));
  await undo(page).focus();
  await page.waitForTimeout(11_000);
  await expect(undo(page)).toBeFocused();
  await undo(page).hover();
  await chartRoot(page).focus();
  await page.waitForTimeout(3000);
  await expect(undo(page)).toBeVisible();
  await page.mouse.move(600, 450);
  await expect(undo(page)).toHaveCount(0, { timeout: 10_000 });
  expect(await names(page)).toEqual([]);
});

test('it is spoken once, again for the next one with the same name, and what comes back is said too', async ({
  page,
}) => {
  await mountIndicators(page, [{ id: 'sma' }, { id: 'sma' }]);
  await listen(page);
  for (let i = 0; i < 2; i++) {
    await page.evaluate(() => window.api.remove(window.api.active[0]!));
    await nextFrame(page);
    expect(await heard(page)).toEqual(['SMA 20 removed']);
  }
  await undo(page).click();
  await expect.poll(() => heard(page)).toContain('SMA 20 added');
});

test('"Default" is the last item once the list was changed. It can be taken back', async ({ page }) => {
  await mountIndicators(page, [{ id: 'sma' }]);
  const all = ['SMA', 'EMA', 'RSI', 'MACD'];
  await menuButton(page).click();
  expect(await items(page)).toEqual(all);
  await item(page, 'RSI').click();
  await menuButton(page).focus();
  await page.keyboard.press('Enter');
  expect(await items(page)).toEqual([...all, 'Default']);
  await page.keyboard.press('End');
  await expect(item(page, 'Default')).toBeFocused();
  await page.keyboard.press('Enter');
  expect(await names(page)).toEqual(['SMA 20', 'Indicators are the default ones']);
  await menuButton(page).click();
  expect(await items(page)).toEqual(all);
  await page.keyboard.press('Escape');
  await undo(page).click();
  expect(await names(page)).toEqual(['SMA 20', 'RSI 14']);
  await menuButton(page).click();
  expect(await items(page)).toEqual([...all, 'Default']);
});

test('legend: false: the row is there. controls: false: it is not, and the page can undo', async ({ page }) => {
  await mountIndicators(page, [{ id: 'sma' }], { options: { legend: false } });
  await page.evaluate(() => window.api.remove(window.api.active[0]!));
  expect(await names(page)).toEqual(['SMA 20 removed']);
  await page.evaluate(() => window.api.update({ controls: false }));
  expect(await names(page)).toEqual([]);
  expect(await page.evaluate(() => [window.api.canUndo, window.api.undo(), window.api.active.length])).toEqual([
    'removed',
    undefined,
    1,
  ]);
});

test('the list of the legend stays open for the next removal, with the row under the line', async ({ page }) => {
  await mountIndicators(page, [{ id: 'sma' }, { id: 'ema' }, { id: 'ema', inputs: { length: 50 } }], { width: 200 });
  const line = page.locator('[data-part=legend-line]');
  const place = await line.boundingBox();
  await openList(page);
  await button(page, 'Remove SMA 20').focus();
  await page.keyboard.press('Enter');
  await nextFrame(page);
  await expect(moreList(page).getByRole('button', { name: 'Remove EMA 20' })).toBeVisible();
  await page.keyboard.press('Escape');
  await expect(more(page)).toBeFocused();
  await expect(form(page)).toHaveCount(0);
  expect((await line.boundingBox())!.y).toBe(place!.y);
  expect((await undo(page).boundingBox())!.y).toBeGreaterThan(place!.y + place!.height - 1);
});

for (const [look, setup] of Object.entries({
  dark: {},
  light: { light: true },
  phone: { light: true, polish: true, width: 390, height: 480 },
})) {
  test(`how it looks, ${look}`, async ({ page }) => {
    await mountIndicators(page, [{ id: 'sma' }, { id: 'ema' }, { id: 'rsi' }], setup);
    await page.evaluate(() => window.api.remove(window.api.active[2]!));
    await nextFrame(page);
    await expect(page.locator('body > div')).toHaveScreenshot(`indicator-removed-${look}.png`, { threshold: 0.05 });
  });
}
