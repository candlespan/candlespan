// The bar of tools beside the chart: what its buttons do, and where it goes when there is no room.
import { expect, test, type Page } from '@playwright/test';
import { nextFrame } from './chart-setup.ts';
import { addDrawings, bar as smallBar, lines, state } from './drawings-setup.ts';
import { at, layout, ready } from './input-setup.ts';
import { errors } from './modules-setup.ts';

const bar = (page: Page) => page.getByRole('toolbar', { name: 'Drawing tools' });
const tool = (page: Page, name: string) => bar(page).getByRole('button', { name });
const click = async (page: Page, x: number, y: number) => page.mouse.click(...(await at(page, x, y)));
const mount = async (page: Page) => {
  await ready(page);
  await addDrawings(page, true, true, 'left');
};

test('a tool from the bar draws, and the bar takes its width from the chart', async ({ page }) => {
  await mount(page);
  const [{ x, width, height }, { x: chart }] = [
    (await bar(page).boundingBox())!,
    (await page.locator('canvas').first().boundingBox())!,
  ];
  expect(x + width).toBeCloseTo(chart, 0);
  expect(height).toBeCloseTo((await page.locator('canvas').first().boundingBox())!.height, 0);
  await expect(page.getByRole('button', { name: /^Draw/ })).toHaveCount(0);
  await expect(tool(page, 'Undo drawing')).toHaveAttribute('aria-disabled', 'true');

  await tool(page, 'Trend line').click();
  await expect(tool(page, 'Trend line')).toHaveAttribute('aria-pressed', 'true');
  await click(page, 200, 200);
  await click(page, 400, 250);
  await expect(tool(page, 'Trend line')).toHaveAttribute('aria-pressed', 'false');
  expect(await lines(page)).toHaveLength(1);
  await expect(smallBar(page)).toBeVisible();
  await tool(page, 'Undo drawing').click();
  expect(await lines(page)).toHaveLength(0);
  expect(await errors(page)).toEqual([]);
});

test('forced colors: a switch that is on can be told from one that is off, with the focus and without', async ({
  page,
  browserName,
}) => {
  test.skip(browserName !== 'chromium', 'Playwright emulates it only there');
  await page.emulateMedia({ forcedColors: 'active' });
  await mount(page);
  const keep = tool(page, 'Keep the tool on');
  await keep.focus();
  const { width, height } = (await keep.boundingBox())!;
  const looks: string[] = [];
  for (const pressed of ['false', 'true', 'false']) {
    await expect(keep).toHaveAttribute('aria-pressed', pressed);
    for (const isFocused of [true, false]) {
      if (isFocused) {
        await keep.focus();
      } else {
        await keep.blur();
      }
      looks.push((await keep.screenshot({ animations: 'disabled' })).toString('base64'));
    }
    await keep.press('Enter');
  }
  const [offFocused, off, onFocused, on, offAgainFocused, offAgain] = looks;
  expect([onFocused === offFocused, on === off]).toEqual([false, false]);
  expect([offAgainFocused === offFocused, offAgain === off]).toEqual([true, true]);
  expect(await keep.boundingBox()).toMatchObject({ width, height });
});

test('"Keep the tool on" draws one after the other, and the switches are saved', async ({ page }) => {
  await mount(page);
  await tool(page, 'Keep the tool on').click();
  await tool(page, 'Magnet').click();
  await tool(page, 'Trend line').click();
  for (const y of [150, 220]) {
    await click(page, 200, y);
    await click(page, 400, y + 40);
  }
  expect(await lines(page)).toHaveLength(2);
  expect(await state(page)).toEqual({ tool: 'trend-line', points: 0 });
  await tool(page, 'Trend line').click();
  expect((await state(page)).tool).toBeNull();
  await tool(page, 'Hide all').click();
  await expect(tool(page, 'Hide all')).toHaveAttribute('aria-pressed', 'true');
  const { magnet, keep, folded } = await page.evaluate(() => (window.chart.chart.saved as any).person.drawings);
  expect({ magnet, keep, folded }).toEqual({ magnet: false, keep: true, folded: undefined });
});

test('folded it is a strip, the chart gets the room, and the keys of the tools still work', async ({ page }) => {
  await mount(page);
  const { width } = await layout(page);
  await tool(page, 'Hide the drawing tools').click();
  await expect(bar(page).getByRole('button')).toHaveCount(1);
  await expect.poll(async () => (await layout(page)).width).toBeGreaterThan(width + 20);
  await click(page, 300, 200);
  await page.keyboard.press('Alt+t');
  expect((await state(page)).tool).toBe('trend-line');
  await page.keyboard.press('Escape');
  await tool(page, 'Show the drawing tools').click();
  await expect(tool(page, 'Rectangle')).toBeVisible();
  await expect.poll(async () => (await layout(page)).width).toBe(width);
});

test('one stop for Tab, with the arrows inside', async ({ page }) => {
  await mount(page);
  expect(
    await bar(page)
      .getByRole('button')
      .evaluateAll((all) => all.filter(({ tabIndex }) => tabIndex === 0).length),
  ).toBe(1);
  await tool(page, 'Trend line').focus();
  await page.keyboard.press('ArrowDown');
  await expect(tool(page, 'Fibonacci retracement')).toBeFocused();
  await page.keyboard.press('End');
  await expect(tool(page, 'Hide the drawing tools')).toBeFocused();
  // The focus stays in the bar when what had it is another button now.
  await page.keyboard.press('Enter');
  await expect(tool(page, 'Show the drawing tools')).toBeFocused();
});

test('a narrow chart has the menu in its place, and the bar again when there is room', async ({ page }) => {
  await mount(page);
  const thrown: string[] = [];
  page.on('pageerror', ({ message }) => thrown.push(message));
  const menu = page.getByRole('button', { name: 'Draw', exact: true });
  const resize = (width: number) => page.evaluate((width) => (window.chart.box.style.width = `${width}px`), width);
  await resize(500);
  await expect(menu).toBeVisible();
  await expect(bar(page)).toBeHidden();
  await resize(800);
  await expect(bar(page)).toBeVisible();
  await expect(menu).toHaveCount(0);
  await nextFrame(page);
  expect(await errors(page)).toEqual([]);
  expect(thrown).toEqual([]);
});
