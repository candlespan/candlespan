// A path: as many points as the trader sets, and the button that ends it.
import { expect, test, type Page } from '@playwright/test';
import type { DrawingsApi } from '../../src/drawings.ts';
import { bar, lines, mountDrawings, state } from './drawings-setup.ts';
import { at } from './input-setup.ts';
import { errors } from './modules-setup.ts';

const chart = (page: Page) => page.locator('[aria-roledescription=chart]');
const finish = (page: Page) => page.getByRole('button', { name: 'Finish', exact: true });
const click = async (page: Page, x: number, y: number) => page.mouse.click(...(await at(page, x, y)));
const count = async (page: Page) => (await lines(page)).map(({ ends }) => ends.length);

const start = async (page: Page, name = 'Path') => {
  await mountDrawings(page, {}, true);
  await page.getByRole('button', { name: 'Draw', exact: true }).click();
  await page.getByRole('menuitemradio', { name, exact: true }).click();
};

test('a double click ends it at its last point, and presses nothing else', async ({ page }) => {
  await start(page);
  await click(page, 200, 300);
  await expect(finish(page)).toHaveCount(0);
  await click(page, 300, 200);
  await expect(finish(page)).toBeVisible();
  await page.mouse.dblclick(...(await at(page, 420, 320)));
  expect(await state(page)).toEqual({ tool: null, points: 0 });
  expect(await count(page)).toEqual([3]);
  await expect(finish(page)).toHaveCount(0);
  await expect(bar(page)).toBeVisible();
  expect(await errors(page)).toEqual([]);
});

test('the button ends it with the points that are set, and a double click on it does not reach the bar', async ({
  page,
}) => {
  await start(page);
  await click(page, 200, 300);
  await click(page, 300, 200);
  // In the page: from here the second click can come too late for a double click.
  const under = await finish(page).evaluate(async (button) => {
    const { left, top, width, height } = button.getBoundingClientRect();
    const [clientX, clientY] = [left + width / 2, top + height / 2];
    const click = (detail: number) => {
      const pressed = document.elementFromPoint(clientX, clientY)!.closest('button');
      pressed?.dispatchEvent(new MouseEvent('click', { bubbles: true, detail, clientX, clientY }));
      return pressed;
    };
    click(1);
    // The bar has its place with the next picture.
    while (!document.elementFromPoint(clientX, clientY)!.closest('[data-part=drawing-bar]')) {
      await new Promise(requestAnimationFrame);
    }
    return click(2)?.title;
  });
  expect(under).toBeTruthy();
  expect(await count(page)).toEqual([2]);
  await expect(bar(page)).toBeVisible();
  await expect(bar(page).locator('[aria-expanded=true]')).toHaveCount(0);
  const drawing = await page.evaluate(
    () => (window.chart.chart.modules as unknown as { drawings: DrawingsApi }).drawings.now.drawings[0]!.drawing,
  );
  expect(drawing.locked).toBeUndefined();
  // Its settings are its look: no fields for the points.
  await page.keyboard.press('Escape');
  await page.evaluate((key) => {
    (window.chart.chart.modules as unknown as { drawings: DrawingsApi }).drawings.edit(key);
  }, drawing.key);
  const form = page.locator('[data-part=drawing-form]');
  await expect(form).toBeVisible();
  await expect(form.getByText('Line width')).toBeVisible();
  await expect(form.getByText('Point 1')).toHaveCount(0);
  expect(await errors(page)).toEqual([]);
});

test('with the keys: Enter on the button ends it, the undo takes a point back, and Escape drops all', async ({
  page,
}) => {
  await start(page);
  const setTwo = async () => {
    await page.keyboard.press('ArrowLeft');
    await page.keyboard.press('Enter');
    await page.keyboard.press('Shift+ArrowLeft');
    await page.keyboard.press('Enter');
    await expect(finish(page)).toBeVisible();
    await finish(page).focus();
    await expect(finish(page)).toBeFocused();
  };
  await setTwo();
  await page.keyboard.press('Escape');
  expect(await state(page)).toEqual({ tool: null, points: 0 });
  await expect(finish(page)).toHaveCount(0);
  await page.evaluate(() => (window.chart.chart.modules as unknown as { drawings: DrawingsApi }).drawings.use('path'));
  await setTwo();
  await page.keyboard.press('ControlOrMeta+KeyZ');
  expect(await state(page)).toEqual({ tool: 'path', points: 1 });
  await expect(finish(page)).toHaveCount(0);
  await expect(chart(page)).toBeFocused();
  await page.keyboard.press('Shift+ArrowUp');
  await page.keyboard.press('Enter');
  await finish(page).focus();
  await expect(finish(page)).toBeFocused();
  await page.keyboard.press('Enter');
  expect(await count(page)).toEqual([2]);
  await expect(chart(page)).toBeFocused();
  // As after a second Enter in the chart.
  await expect(page.locator('[data-part=drawings-spoken]')).toHaveText(/^Path added, \S+ to \S+$/);
  expect(await errors(page)).toEqual([]);
});

test('no button for a tool with a fixed number of points, nor for a page with buttons of its own', async ({ page }) => {
  await start(page, 'Triangle');
  await click(page, 200, 300);
  await click(page, 300, 200);
  await expect(finish(page)).toHaveCount(0);
  const points = await page.evaluate(() => {
    const { drawings } = window.chart.chart.modules as unknown as { drawings: DrawingsApi };
    drawings.update({ controls: false });
    drawings.use('path');
    return drawings.now.points;
  });
  expect(points).toBe(0);
  await click(page, 200, 300);
  await click(page, 300, 200);
  expect(await state(page)).toEqual({ tool: 'path', points: 2 });
  await expect(finish(page)).toHaveCount(0);
  await page.evaluate(() => (window.chart.chart.modules as unknown as { drawings: DrawingsApi }).drawings.finish());
  expect(await count(page)).toEqual([2]);
  expect(await errors(page)).toEqual([]);
});

test.describe('with a finger', () => {
  test.use({ hasTouch: true });

  test('taps set points, and the button is large enough and in sight', async ({ page }) => {
    await start(page);
    for (const [x, y] of [
      [150, 300],
      [250, 200],
      [350, 300],
    ] as const) {
      await page.touchscreen.tap(...(await at(page, x, y)));
    }
    expect(await state(page)).toEqual({ tool: 'path', points: 3 });
    expect((await finish(page).boundingBox())!.height).toBeGreaterThanOrEqual(44);
    await finish(page).tap();
    expect(await count(page)).toEqual([3]);
    await expect(chart(page)).toBeFocused();
    expect(await errors(page)).toEqual([]);
  });
});
