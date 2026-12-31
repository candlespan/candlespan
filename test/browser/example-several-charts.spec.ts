// The example examples/gallery/several-charts: all modules in four charts, with one row for all of them.
import { expect, test, type Page } from '@playwright/test';

const errors: string[] = [];

async function open(page: Page): Promise<void> {
  errors.length = 0;
  page.on('pageerror', (error) => void errors.push(String(error)));
  page.on('console', (message) => message.type() === 'error' && errors.push(message.text()));
  await page.goto('/examples/gallery/several-charts/');
}

const charts = (page: Page) => page.locator('#charts > div');
const legends = (page: Page) => page.locator('[data-part=legend]');
const framed = (page: Page, i: number) => charts(page).nth(i).locator('[data-part=frame]:visible');

test.afterEach(() => expect(errors).toEqual([]));

test('every button of the row opens inside of the window, for each chart, and closes again', async ({ page }) => {
  test.setTimeout(120_000);
  await page.setViewportSize({ width: 1280, height: 720 });
  await open(page);
  await expect(legends(page)).toHaveText([/ACME.*\d/s, /ACME.*\d/s, /ACME.*\d/s, /ACME.*\d/s], { timeout: 15_000 });
  for (const i of [0, 3]) {
    const box = (await charts(page).nth(i).boundingBox())!;
    await page.mouse.click(box.x + box.width / 2, box.y + box.height / 2);
    await expect(framed(page, i)).toHaveCount(1);
    const openers = page.locator('#row button[aria-expanded]:visible');
    const count = await openers.count();
    expect(count).toBeGreaterThan(5);
    for (let n = 0; n < count; n++) {
      const name = await openers.nth(n).evaluate((button) => button.getAttribute('aria-label') ?? button.textContent);
      await openers.nth(n).click();
      const opened = page.locator('[data-candlespan-open]:visible');
      await expect(opened, `${name} of chart ${i}`).toHaveCount(1);
      const place = (await opened.boundingBox())!;
      expect(place.x, name!).toBeGreaterThanOrEqual(0);
      expect(place.x + place.width, name!).toBeLessThanOrEqual(1280);
      expect(place.y, name!).toBeGreaterThanOrEqual(0);
      // A panel below a chart is part of the page around it, and scrolls there.
      const isPopup = await opened.evaluate((element) => getComputedStyle(element).position === 'absolute');
      if (isPopup) {
        expect(place.y + place.height, name!).toBeLessThanOrEqual(720);
      }
      // Sooner it would be the second press of a double click.
      await page.waitForTimeout(600);
      await page.keyboard.press('Escape');
      await expect(opened, `${name} of chart ${i}`).toHaveCount(0);
    }
  }
});

test('the watchlist and the ticket go with the chart in use', async ({ page }) => {
  await page.setViewportSize({ width: 1280, height: 720 });
  await open(page);
  await expect(page.locator('#in-use')).toHaveText('Chart in use: ACME');
  await page.getByRole('button', { name: 'ZETA', exact: true }).click();
  await expect(legends(page)).toHaveText([/ZETA.*\d/s, /ZETA.*\d/s, /ZETA.*\d/s, /ZETA.*\d/s], { timeout: 15_000 });
  await expect(page.locator('#in-use')).toHaveText('Chart in use: ZETA');
});

test('on a phone one chart at a time, and the symbol stays', async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 780 });
  await open(page);
  await expect(legends(page)).toHaveText([/ACME.*\d/s], { timeout: 15_000 });
  await expect(page.locator('[data-part=frame]:visible')).toHaveCount(0);
  await page.getByRole('button', { name: 'ZETA', exact: true }).click();
  await page.getByRole('navigation', { name: 'Chart' }).getByRole('button', { name: '30s' }).click();
  await expect(legends(page)).toHaveText([/ZETA.*\d/s]);
  await expect(page.locator('#in-use')).toHaveText('Chart in use: ZETA');
  // Nothing is wider than the phone.
  expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBe(390);
});

test('the exercise: one time in bars of four widths, with another symbol, and where a bar is missing', async ({
  page,
}) => {
  await page.setViewportSize({ width: 1280, height: 720 });
  await open(page);
  const exercise = page.getByRole('button', { name: 'Exercise' });
  await exercise.click();
  // Not only the name and the interval, which stand there before the bars: until these are there a key moves nothing.
  await expect(legends(page)).toHaveText([/FIXED.*Latest/, /FIXED.*Latest/, /FIXED.*Latest/, /FIXED.*Latest/], {
    timeout: 15_000,
  });
  const plot = (i: number) => charts(page).nth(i).locator('[aria-roledescription=chart]');
  const left = async (count: number) => {
    for (let i = 0; i < count; i++) {
      await page.keyboard.press('Shift+ArrowLeft');
    }
  };
  /** Null: this chart has no crosshair, and says its latest bar. */
  const bars = (...times: (string | null)[]) =>
    expect(legends(page)).toHaveText(times.map((time) => (time ? new RegExp(`Selected.* ${time} UTC`) : /Latest/)));

  // The first press shows the last bar, 10:02:55.
  await plot(0).focus();
  await left(24);
  await bars('10:01:00', '10:01:00', '10:01:00', '10:01');
  await left(1);
  await bars('10:00:55', '10:00:45', '10:00:30', '10:00');
  await left(4);
  await bars('10:00:35', '10:00:30', '10:00:30', '10:00');
  await page.keyboard.press('Escape');
  // The other way the first of the shorter bars counts.
  await plot(3).focus();
  await left(3);
  await bars('10:00:00', '10:00:00', '10:00:00', '10:00');
  await page.keyboard.press('Escape');

  await page.getByRole('checkbox', { name: /another symbol/ }).check();
  await expect(legends(page)).toHaveText([/FIXED/, /FIXED/, /FIXED/, /QUIET.*Latest/]);
  await plot(0).focus();
  await left(24);
  await bars('10:01:00', '10:01:00', '10:01:00', '10:01');
  await left(5);
  await bars('10:00:35', '10:00:30', '10:00:30', null);

  // The watchlist puts all four together again.
  await page.getByRole('button', { name: 'ZETA', exact: true }).click();
  await expect(legends(page)).toHaveText([/ZETA.*\d/s, /ZETA.*\d/s, /ZETA.*\d/s, /ZETA.*\d/s]);
  await expect(page.getByRole('checkbox', { name: /another symbol/ })).toBeHidden();
  await expect(exercise).toHaveAttribute('aria-pressed', 'false');
});
