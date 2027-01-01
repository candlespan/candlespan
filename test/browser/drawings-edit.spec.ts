// The small bar of a selected line, and undo.
import { expect, test, type Page } from '@playwright/test';
import { bar, button, inputs, lines, mountDrawings } from './drawings-setup.ts';
import { giveFinger } from './finger-setup.ts';
import { drag, shown } from './input-setup.ts';
import { errors } from './modules-setup.ts';

async function drawLine(page: Page): Promise<void> {
  await mountDrawings(page);
  await button(page).click();
  await drag(page, [300, 300], [500, 200]);
  await expect(bar(page)).toBeVisible();
}
const control = (page: Page, name: string | RegExp) => bar(page).getByRole('button', { name });
const pick = async (page: Page, of: RegExp, name: string) => {
  await control(page, of).click();
  await page.getByRole('menuitemradio', { name, exact: true }).click();
};

test('an option of a tool of the page without a label is written as it is, whatever its name', async ({ page }) => {
  await mountDrawings(page);
  await page.evaluate(() => {
    const { drawings, trendLine } = window.harness;
    const [options, labels, icons] = [['constructor', 'other'], { other: 'Other' }, { other: 'M3 12h18' }];
    const kind = { type: 'choice', label: 'Kind', options, labels, icons, default: 'constructor' } as const;
    const own = { ...trendLine, inputs: { ...trendLine.inputs, kind } };
    window.chart.chart.update({ modules: [drawings({ available: [own as never], magnet: false, place: 'top' })] });
  });
  await button(page).click();
  await drag(page, [300, 300], [500, 200]);
  await pick(page, /^Kind: constructor$/, 'Other');
  await expect(control(page, 'Kind: Other')).toBeVisible();
  expect(await errors(page)).toEqual([]);
});

test('color, width, style and extension of the selected line, and all of it back with Ctrl+Z', async ({ page }) => {
  await drawLine(page);
  const before = await inputs(page);
  await pick(page, /^Line width/, '4 px');
  await pick(page, /^Line style/, 'Dashed');
  await pick(page, /^Extend/, 'Right');
  await expect(control(page, 'Line width: 4 px')).toBeVisible();
  expect(await inputs(page)).toEqual({ ...before, width: 4, style: 'dashed', extend: 'right' });
  // As a color field does it while a trader moves through the colors: many on the way, one at the end.
  await bar(page)
    .getByRole('button', { name: /^Color: / })
    .evaluate((field: HTMLButtonElement) => {
      for (const color of ['#ff0000', '#ff8800', '#00aa88']) {
        field.value = color;
        field.dispatchEvent(new Event('input', { bubbles: true }));
      }
      field.dispatchEvent(new Event('change', { bubbles: true }));
    });
  expect(await inputs(page)).toMatchObject({ color: '#00aa88' });
  await expect
    .poll(() => page.evaluate(() => window.harness.count(window.chart.canvas('base'), '#00aa88')))
    .toBeGreaterThan(50);

  // The focus is still in the bar.
  await control(page, /^Extend/).focus();
  await page.keyboard.press('Control+z');
  expect(await inputs(page)).toMatchObject({ color: before!.color!, extend: 'right' });
  for (let i = 0; i < 3; i++) {
    await page.keyboard.press('Control+z');
  }
  expect(await inputs(page)).toEqual(before);
  await page.keyboard.press('Control+Shift+z');
  expect(await inputs(page)).toEqual({ ...before, width: 4 });
  expect(await errors(page)).toEqual([]);
});

test('an arrow that is held on a slider of the colors is one step of the undo, also when Escape closes them meanwhile', async ({
  page,
}) => {
  await drawLine(page);
  const colorOf = async () => (await inputs(page))!.color;
  const colors = [await colorOf()];
  const hold = async (key: string) => {
    for (let i = 0; i < 6; i++) {
      await page.keyboard.down(key);
    }
    expect(colors).not.toContain(await colorOf());
    colors.push(await colorOf());
  };
  await control(page, /^Color: /).press('Enter');
  await page.getByRole('slider', { name: 'Hue' }).focus();
  await hold('ArrowLeft');
  await page.keyboard.up('ArrowLeft');
  await hold('ArrowLeft');
  // Nothing tells that the first one went up, as on a Mac with Cmd.
  await page.getByRole('slider', { name: 'Hue' }).evaluate((slider) => {
    const down = { key: 'ArrowUp', bubbles: true, cancelable: true };
    for (const repeat of [false, true]) {
      slider.dispatchEvent(new KeyboardEvent('keydown', { ...down, repeat }));
    }
  });
  colors.push(await colorOf());
  await page.keyboard.up('ArrowLeft');
  await hold('ArrowRight');
  await page.keyboard.press('Escape');
  await expect(page.getByRole('slider')).toHaveCount(0);
  await page.keyboard.up('ArrowRight');
  expect(await colorOf()).toBe(colors.at(-1));
  await expect(control(page, /^Color: /)).toBeFocused();
  for (const color of colors.slice(0, -1).reverse()) {
    await page.keyboard.press('Control+z');
    expect(await colorOf()).toBe(color);
  }
  expect(await errors(page)).toEqual([]);
});

test('a deleted line is back with the button, and the wheel in the bar moves no chart', async ({ page }) => {
  await drawLine(page);
  const before = await lines(page);
  const { barWidth } = await shown(page);
  await control(page, 'Delete').hover();
  await page.mouse.wheel(0, 200);
  await control(page, 'Delete').click();
  expect(await lines(page)).toEqual([]);
  await page.getByRole('button', { name: 'Undo drawing' }).click();
  expect([await lines(page), (await shown(page)).barWidth]).toEqual([before, barWidth]);
  await expect(page.getByRole('button', { name: 'Redo drawing' })).toBeEnabled();
});

test.describe('on a phone', () => {
  test.use({ hasTouch: true, viewport: { width: 320, height: 600 } });
  test.beforeEach(({ page, browserName }) => giveFinger(page, browserName));

  test('the bar and its list fit into the plot', async ({ page }) => {
    await mountDrawings(page, { width: 320, height: 480 });
    await button(page).click();
    await drag(page, [60, 300], [200, 200]);
    await control(page, /^Extend/).tap();
    const plot = (await page.locator('[aria-roledescription]').boundingBox())!;
    for (const box of [(await bar(page).boundingBox())!, (await page.getByRole('menu').boundingBox())!]) {
      expect(box.x).toBeGreaterThanOrEqual(plot.x);
      expect(box.x + box.width).toBeLessThanOrEqual(plot.x + plot.width - 50);
    }
    await page.getByRole('menuitemradio', { name: 'Both sides' }).tap();
    expect(await inputs(page)).toMatchObject({ extend: 'both' });
  });
});
