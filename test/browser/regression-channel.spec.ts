// The line of least squares between two bars, in a real browser. Its values are in test/unit/drawings/regression-channel.test.ts.
import { expect, test, type Page } from '@playwright/test';
import type { DrawingsApi } from '../../src/drawings.ts';
import { nextFrame } from './chart-setup.ts';
import { choiceIn, choose } from './choose.ts';
import { bar, fromMenu, inputs, lines, mountDrawings, state } from './drawings-setup.ts';
import { giveFinger } from './finger-setup.ts';
import { at, drag } from './input-setup.ts';
import { errors } from './modules-setup.ts';

const pick = async (page: Page) => {
  await page.getByRole('button', { name: /^Draw(:|$)/ }).click();
  await page.getByRole('menuitemradio', { name: 'Regression channel', exact: true }).click();
};
const click = async (page: Page, x: number, y: number) => page.mouse.click(...(await at(page, x, y)));
const form = (page: Page) => page.locator('[data-part=drawing-form]');
/** Where its points stand from left to right, whatever price was clicked. */
const places = async (page: Page) => (await lines(page)).map(({ ends }) => ends.map(([x]) => x));
/** The height of the line of least squares at both points, from the closes of the page. Worked out from the angle and the middle. */
const heights = (page: Page) =>
  page.evaluate(() => {
    const { chart } = window.chart;
    const [{ drawing } = { drawing: undefined }] = (chart.modules as unknown as { drawings: DrawingsApi }).drawings.now
      .drawings;
    const { bars, y } = (
      chart as unknown as {
        picture: { drawn: { frames: { bars: { time: number; close: number }[]; y(price: number): number }[] } };
      }
    ).picture.drawn.frames[0]!;
    const [from, to] = drawing!.points
      .map(({ time }) => bars.findIndex((bar) => bar.time === time))
      .sort((a, b) => a - b) as [number, number];
    const closes = bars.slice(from, to + 1).map(({ close }) => close);
    const middle = (closes.length - 1) / 2;
    const mean = closes.reduce((sum, close) => sum + close, 0) / closes.length;
    const slope =
      closes.reduce((sum, close, i) => sum + (i - middle) * close, 0) /
      closes.reduce((sum, _, i) => sum + (i - middle) ** 2, 0);
    return [y(mean - slope * middle), y(mean + slope * middle)];
  });

test('two clicks at any price, and a handle on the line takes its end to another bar', async ({ page }) => {
  await mountDrawings(page, {}, true);
  await pick(page);
  await click(page, 300, 60);
  await click(page, 500, 400);
  expect(await state(page)).toEqual({ tool: null, points: 0 });
  const [[from, to] = []] = await places(page);
  expect([from, to]).toEqual([expect.closeTo(300, -1), expect.closeTo(500, -1)]);
  // Sooner it would be the second click of a double click.
  await page.waitForTimeout(600);
  const [, end] = await heights(page);
  await drag(page, [to!, end!], [to! + 100, end! + 50]);
  expect(await places(page)).toEqual([[from, expect.closeTo(to! + 100, -1)]]);
  await page.keyboard.press('Control+z');
  expect(await places(page)).toEqual([[from, to]]);
  expect(await errors(page)).toEqual([]);
});

test('its settings: deviations and on to the right, two dates and no price', async ({ page }) => {
  await mountDrawings(page, {}, true);
  await pick(page);
  await click(page, 300, 200);
  await click(page, 500, 200);
  await fromMenu(page, 'Settings');
  await expect(form(page).getByText('Price')).toHaveCount(0);
  await expect(form(page).getByText('Date')).toHaveCount(2);
  const field = form(page).getByRole('textbox', { name: 'Standard deviations' });
  await expect(field).toHaveValue('2');
  await field.fill('two');
  await field.press('Enter');
  await expect(form(page)).toContainText('Not a number');
  // With the wide digits of a Japanese keyboard, and stored with the usual ones.
  await field.fill('１．５');
  await field.press('Enter');
  await expect(form(page)).not.toContainText('Not a number');
  await choose(choiceIn(form(page), 'Extend'), 'Right');
  expect(await inputs(page)).toMatchObject({ deviations: '1.5', extend: 'right' });
  expect(await errors(page)).toEqual([]);
});

test('with the keyboard alone', async ({ page }) => {
  await mountDrawings(page, {}, true);
  await page.getByRole('button', { name: /^Draw(:|$)/ }).focus();
  await page.keyboard.press('Enter');
  await page.getByRole('menuitemradio', { name: 'Regression channel' }).press('Enter');
  await page.locator('[aria-roledescription=chart]').focus();
  await page.keyboard.press('Shift+ArrowLeft');
  await page.keyboard.press('Enter');
  await page.keyboard.press('Shift+ArrowRight');
  await page.keyboard.press('Enter');
  await expect(page.locator('[data-part=drawings-spoken]')).toHaveText(
    /^Regression channel added, .*\d{4}.* to .*\d{4}/,
  );
  const [before] = await places(page);
  await page.keyboard.press('ArrowLeft');
  expect((await places(page))[0]![0]).toBeLessThan(before![0]!);
  await page.keyboard.press('Delete');
  expect([await lines(page), await errors(page)]).toEqual([[], []]);
});

test('its context menu', async ({ page }) => {
  await mountDrawings(page, {}, true);
  await page.evaluate(() =>
    window.chart.chart.update({
      modules: [
        window.harness.drawings({ available: window.harness.drawingTools }),
        window.harness.contextMenu(),
      ] as never,
    }),
  );
  await page.getByRole('button', { name: 'Lines', exact: true }).click();
  await page.getByRole('menuitemradio', { name: 'Regression channel' }).click();
  await click(page, 300, 200);
  await click(page, 500, 200);
  await page.waitForTimeout(600);
  const [start] = await heights(page);
  const [x, y] = await at(page, (await places(page))[0]![0]!, start!);
  await page.mouse.click(x, y, { button: 'right' });
  await page.getByRole('menuitem', { name: 'Copy', exact: true }).click();
  expect(await lines(page)).toHaveLength(2);
  expect(await errors(page)).toEqual([]);
});

test('the way to it leaves the prices of the chart alone, whatever price was clicked', async ({ page }) => {
  await mountDrawings(page, {}, true);
  await pick(page);
  await click(page, 300, 200);
  await click(page, 500, 200);
  const [before] = await lines(page);
  const isThere = await page.evaluate(() => {
    const { drawings } = window.chart.chart.modules as unknown as { drawings: DrawingsApi };
    const { key, points } = drawings.now.drawings[0]!.drawing;
    drawings.change(key, { points: points.map((point) => ({ ...point, price: point.price * 100 })) });
    return drawings.goTo(key);
  });
  expect(isThere).toBe(true);
  await page.evaluate(() => {
    const { drawings } = window.chart.chart.modules as unknown as { drawings: DrawingsApi };
    drawings.undo();
  });
  expect((await lines(page))[0]!.ends.map(([, y]) => y)).toEqual(before!.ends.map(([, y]) => y));
  expect(await errors(page)).toEqual([]);
});

test.describe('with a finger', () => {
  test.use({ hasTouch: true, viewport: { width: 390, height: 700 } });
  test.beforeEach(({ page, browserName }) => giveFinger(page, browserName));

  test('two taps', async ({ page }) => {
    await mountDrawings(page, { width: 390, height: 500 }, true);
    await page.getByRole('button', { name: /^Draw(:|$)/ }).tap();
    await page.getByRole('menuitemradio', { name: 'Regression channel', exact: true }).tap();
    await page.touchscreen.tap(...(await at(page, 100, 300)));
    await nextFrame(page);
    expect(await state(page)).toEqual({ tool: 'regression-channel', points: 1 });
    await page.touchscreen.tap(...(await at(page, 250, 200)));
    await expect(bar(page)).toBeVisible();
    expect(await state(page)).toEqual({ tool: null, points: 0 });
    expect((await places(page))[0]).toHaveLength(2);
    expect(await errors(page)).toEqual([]);
  });
});
