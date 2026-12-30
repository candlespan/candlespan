// Whole lists of indicators by name: `sets` of the indicators, in a chart with a volume, a comparison and a drawing.
import { expect, test, type Page } from '@playwright/test';
import { button, menuButton, names } from './indicators-setup.ts';
import { dialog, inDialog, mount, openSets, press, type ApiWithSets } from './indicator-sets-setup.ts';

const active = (page: Page) => page.evaluate(() => JSON.stringify(window.api.active));

test('two EMAs and an RSI take the place of the MACD with one press, and Undo brings it back', async ({ page }) => {
  await mount(page);
  const others = () =>
    page.evaluate(() => {
      const { volume, drawings } = window.chart.chart.modules as unknown as {
        volume: { now: object };
        drawings: { now: { drawings: object[] } };
      };
      return JSON.stringify([volume.now, drawings.now.drawings, window.chart.chart.state.barWidth]);
    });
  const before = [await active(page), await others()];
  await openSets(page);
  await expect(inDialog(page, /^Trend/)).toContainText('EMA 12 · EMA 26 · RSI 14');
  await press(page, /^Trend/);
  await expect(dialog(page)).toHaveCount(0);
  await expect
    .poll(() => names(page))
    .toEqual(expect.arrayContaining(['EMA 12', 'EMA 26', 'RSI 14', 'Indicators of Trend']));
  expect(await page.evaluate(() => window.saved.length)).toBe(1);
  expect(await others()).toBe(before[1]);
  await button(page, 'Undo').click();
  expect([await active(page), await others()]).toEqual(before);
  expect(await page.evaluate(() => window.saved.length)).toBe(2);
});

test('one that this customer does not have is said before anything changes', async ({ page }) => {
  await mount(page);
  await page.evaluate(() => window.api.update({ denied: { rsi: 'Not for your account' } }));
  const before = await active(page);
  await openSets(page);
  await press(page, /^Swing/);
  await expect(dialog(page)).toContainText('RSI: Not for your account');
  await page.keyboard.press('Escape');
  // One step back, with the focus on the set.
  await expect(inDialog(page, /^Swing/)).toBeFocused();
  expect(await active(page)).toBe(before);
  await page.keyboard.press('Enter');
  await press(page, 'Use available');
  await expect(dialog(page)).toHaveCount(0);
  expect(JSON.parse(await active(page)).map(({ id }: { id: string }) => id)).toEqual(['sma']);
});

test('without our controls the page opens the list, and the focus goes back to its button', async ({ page }) => {
  await mount(page);
  await page.evaluate(() => {
    window.api.update({ controls: false });
    const own = Object.assign(document.createElement('button'), { textContent: 'Sets' });
    own.addEventListener('click', () => (window.api as ApiWithSets).sets.open(own));
    document.body.prepend(own);
  });
  await button(page, 'Sets').focus();
  await page.keyboard.press('Enter');
  await expect(dialog(page)).toBeVisible();
  await page.keyboard.press('Escape');
  await expect(dialog(page)).toHaveCount(0);
  await expect(button(page, 'Sets')).toBeFocused();
});

test('in a chart so narrow that the button of the indicators is in "More", the sets are there too, and the focus goes back', async ({
  page,
}) => {
  await mount(page, { folded: true });
  const more = page.getByRole('button', { name: 'More', exact: true });
  await expect(menuButton(page)).toBeHidden();
  const open = async () => {
    await more.click();
    await page.getByRole('menuitem', { name: /^Indicators/ }).click();
    await page.getByRole('menuitem', { name: 'Indicator sets' }).click();
    await expect(dialog(page)).toBeVisible();
  };
  await open();
  const { x, width } = (await dialog(page).boundingBox())!;
  expect([x >= 0, x + width <= page.viewportSize()!.width]).toEqual([true, true]);
  await page.keyboard.press('Escape');
  await expect(dialog(page)).toHaveCount(0);
  await expect(more).toBeFocused();
  await open();
  await press(page, /^Trend/);
  await expect(dialog(page)).toHaveCount(0);
  await expect
    .poll(async () => JSON.parse(await active(page)).map(({ id }: { id: string }) => id))
    .toEqual(['ema', 'ema', 'rsi']);
  await expect(more).toBeFocused();
});

test('the example: one press for each set, and Undo', async ({ page }) => {
  const problems: string[] = [];
  page.on('pageerror', (error) => problems.push(String(error)));
  page.on('console', (message) => message.type() === 'error' && problems.push(message.text()));
  await page.goto('/examples/gallery/indicator-sets/');
  const rows = page.locator('[data-part=legend-row]');
  await expect(rows.filter({ hasText: 'MACD 12 26 9' })).toContainText(/\d\.\d/);
  for (const [name, row] of [
    ['Reversal', 'Stochastic 21 3 3'],
    ['Trend', 'EMA 26'],
  ] as const) {
    await openSets(page);
    await press(page, new RegExp(`^${name}`));
    await expect(rows.filter({ hasText: row })).toContainText(/\d\.\d/, { timeout: 20_000 });
  }
  await button(page, 'Undo').click();
  await expect(rows.filter({ hasText: 'Stochastic 21 3 3' })).toBeVisible();
  expect(problems).toEqual([]);
});
