// Our own colors to choose from, which a field for a color opens.
import { expect, test, type Page } from '@playwright/test';
import { field, form, mountIndicators, openForm } from './indicators-setup.ts';
import { errors } from './modules-setup.ts';

const color = (page: Page) => field(page, 'Color');
const picker = (page: Page) => page.getByRole('dialog', { name: 'Color', exact: true });
const slider = (page: Page, name: string) => picker(page).getByRole('slider', { name });
const now = (page: Page) => page.evaluate(() => window.api.active[0]!.inputs.color);

async function mount(page: Page): Promise<void> {
  await mountIndicators(page, [{ id: 'sma', inputs: { color: '#3b82f6' } }]);
  await openForm(page, 'SMA 20');
}

test('a press on a color of the palette is on the chart at once and closes the colors, but not the form', async ({
  page,
}) => {
  await mount(page);
  await color(page).click();
  await expect(picker(page).getByRole('button', { name: '#3b82f6' })).toBeFocused();
  await expect(picker(page).getByRole('button', { pressed: true })).toHaveCount(1);
  await picker(page).getByRole('button', { name: '#d9730d' }).click();
  await expect(picker(page)).toHaveCount(0);
  expect(await now(page)).toBe('#d9730d');
  await expect(color(page)).toHaveText('#d9730d');
  await expect(color(page)).toBeFocused();
  expect(await errors(page)).toEqual([]);
});

test('with the keyboard: arrows in the palette and on the sliders, and Escape closes only the colors', async ({
  page,
}) => {
  await mount(page);
  await color(page).focus();
  await page.keyboard.press('Enter');
  await page.keyboard.press('ArrowDown');
  await expect(picker(page).getByRole('button', { name: '#1e4fa8' })).toBeFocused();
  await slider(page, 'Hue').focus();
  await page.keyboard.press('Shift+ArrowRight');
  await expect(slider(page, 'Hue')).toHaveAttribute('aria-valuenow', '227');
  await slider(page, 'Saturation and brightness').focus();
  for (let i = 0; i < 10; i++) {
    await page.keyboard.press('Shift+ArrowLeft');
  }
  // A gray has no hue. The slider keeps the one that it had.
  await expect(slider(page, 'Hue')).toHaveAttribute('aria-valuenow', '227');
  expect(await now(page)).toBe('#f5f5f5');
  await expect(slider(page, 'Saturation and brightness')).toHaveAttribute(
    'aria-valuetext',
    'Saturation 0%, brightness 96%',
  );
  await page.keyboard.press('Escape');
  await expect(picker(page)).toHaveCount(0);
  await expect(form(page)).toBeVisible();
  await expect(color(page)).toBeFocused();
  expect(await errors(page)).toEqual([]);
});

test('a drag over the area changes the color on the way, also when it leaves the area', async ({ page }) => {
  await mount(page);
  await color(page).click();
  const box = (await slider(page, 'Saturation and brightness').boundingBox())!;
  await page.mouse.move(box.x + box.width / 2, box.y + box.height / 2);
  await page.mouse.down();
  const first = await now(page);
  expect(first).not.toBe('#3b82f6');
  await page.mouse.move(box.x - 30, box.y - 30, { steps: 3 });
  expect(await now(page)).toBe('#ffffff');
  await page.mouse.up();
  await expect(picker(page)).toBeVisible();
  // A press beside it closes it.
  await form(page).first().getByText('Line width').click();
  await expect(picker(page)).toHaveCount(0);
  expect(await errors(page)).toEqual([]);
});

test('a code can be typed, with or without #, and what is no color changes nothing', async ({ page }) => {
  await mount(page);
  await color(page).click();
  const code = picker(page).getByRole('textbox', { name: 'Color code' });
  await code.fill('0F8');
  expect(await now(page)).toBe('#3b82f6');
  await code.fill('00ff8');
  await code.press('Enter');
  await expect(code).toHaveAttribute('aria-invalid', 'true');
  expect(await now(page)).toBe('#3b82f6');
  await code.fill('0F8');
  await code.press('Enter');
  await expect(picker(page)).toHaveCount(0);
  expect(await now(page)).toBe('#00ff88');
  await expect(form(page)).toBeVisible();
  expect(await errors(page)).toEqual([]);
});

test.describe('on a phone', () => {
  test.use({ viewport: { width: 390, height: 700 }, hasTouch: true });
  test('all of it is in the window, and a finger can hit each color', async ({ page }) => {
    await mount(page);
    await color(page).tap();
    await expect(picker(page)).toBeInViewport({ ratio: 1 });
    const { width, height } = (await picker(page).getByRole('button').first().boundingBox())!;
    expect(Math.min(width, height)).toBeGreaterThanOrEqual(36);
    await picker(page).getByRole('button', { name: '#a05cf0' }).tap();
    expect(await now(page)).toBe('#a05cf0');
  });
});
