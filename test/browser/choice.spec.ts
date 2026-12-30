// The field that opens a list of ours, in the form of the settings.
import { expect, test, type Page } from '@playwright/test';
import { nextFrame, open } from './chart-setup.ts';
import { choiceIn } from './choose.ts';
import { errors } from './modules-setup.ts';

async function mount(page: Page, height = 420): Promise<void> {
  await open(page);
  await page.evaluate((height) => {
    const { harness } = window;
    window.chart = harness.mount({
      width: 700,
      height,
      bare: true,
      bars: 300,
      chart: { modules: [harness.volume(), harness.chartSettings()] },
    });
  }, height);
  await nextFrame(page);
  await page.getByRole('button', { name: 'Settings', exact: true }).click();
}
const field = (page: Page, name = 'Time zone') => choiceIn(page, name);
const list = (page: Page) => page.locator('[popover]');
const option = (page: Page, name: string) => page.getByRole('menuitemradio', { name, exact: true });

test('with the keyboard: the arrows open and move, Enter picks, Escape closes only the list', async ({ page }) => {
  await mount(page);
  await field(page, 'Color').focus();
  await page.keyboard.press('ArrowDown');
  await expect(field(page, 'Color')).toHaveAttribute('aria-expanded', 'true');
  await expect(option(page, 'Neutral')).toBeFocused();
  await page.keyboard.press('ArrowDown');
  await expect(option(page, 'As the candles')).toBeFocused();
  await page.keyboard.press('Escape');
  await expect(list(page)).toHaveCount(0);
  await expect(field(page, 'Color')).toBeFocused();
  await expect(field(page, 'Color')).toHaveText('Neutral');
  await page.keyboard.press('Enter');
  await page.keyboard.press('ArrowDown');
  await page.keyboard.press('Enter');
  await expect(list(page)).toHaveCount(0);
  await expect(field(page, 'Color')).toHaveText('As the candles');
  await expect(field(page, 'Color')).toBeFocused();
  expect(await errors(page)).toEqual([]);
});

test('a long list has a field to search: a part of the name and Enter', async ({ page }) => {
  await mount(page);
  await field(page).click();
  await expect(page.getByRole('textbox', { name: 'Search' })).toBeFocused();
  await page.keyboard.type('tokyo');
  await expect(page.getByRole('menuitemradio')).toHaveText(['Asia/Tokyo']);
  await page.keyboard.press('Enter');
  await expect(field(page)).toHaveText('Asia/Tokyo');
  expect(await page.evaluate(() => window.chart.chart.state.timezone)).toBe('Asia/Tokyo');
  expect(await errors(page)).toEqual([]);
});

test('the whole list is in the window, also where the form ends sooner, and opens upwards at the bottom', async ({
  page,
}) => {
  await page.setViewportSize({ width: 800, height: 420 });
  await mount(page);
  for (const name of ['Time zone', 'Color']) {
    await field(page, name).scrollIntoViewIfNeeded();
    await field(page, name).click();
    const [own, opened] = [(await field(page, name).boundingBox())!, (await list(page).boundingBox())!];
    expect(opened.y).toBeGreaterThanOrEqual(0);
    expect(opened.y + opened.height).toBeLessThanOrEqual(420);
    expect(opened.x + opened.width).toBeLessThanOrEqual(800);
    expect(opened.width).toBeGreaterThanOrEqual(own.width);
    // Beside the field and not over it.
    expect(opened.y >= own.y + own.height || opened.y + opened.height <= own.y).toBe(true);
    // It lies over everything.
    const last = (await page.getByRole('menuitemradio').last().boundingBox())!;
    if (last.y + last.height <= opened.y + opened.height) {
      expect(
        await page.evaluate(
          ([x, y]) => document.elementFromPoint(x!, y!)?.getAttribute('role'),
          [last.x + 20, last.y + last.height / 2],
        ),
      ).toBe('menuitemradio');
    }
    await page.keyboard.press('Escape');
  }
});

test('a press beside it closes it, and so does a scroll that moves the field', async ({ page }) => {
  await page.setViewportSize({ width: 800, height: 420 });
  await mount(page, 300);
  await field(page).click();
  await expect(list(page)).toBeVisible();
  await page.mouse.click(120, 150);
  await expect(list(page)).toHaveCount(0);
  await field(page).click();
  await page.locator('[data-part=side]').evaluate((side) => void (side.scrollTop += 15));
  await expect(list(page)).toHaveCount(0);
});
