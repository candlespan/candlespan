// Percent in the menu of priceScale(), also since a day. What the core does with it is in percent.spec.ts and picked-day.spec.ts.
import { expect, test, type Page } from '@playwright/test';
import type { ScaleChoice } from '../../src/scales.ts';
import { nextFrame } from './chart-setup.ts';
import { chartRoot, isInside, setLook } from './indicators-setup.ts';
import { item, menu, openWith, scaleButton } from './menu-setup.ts';
import { errors } from './modules-setup.ts';
import { button, mountScales, saved, setToday } from './scales-setup.ts';

const PERCENT = { scale: 'linear', labels: 'percent', since: null } as const;
const DAY = '2026-03-12';
const AT = { ...PERCENT, since: DAY };

const labels = (page: Page) => page.evaluate(() => window.chart.chart.state.priceLabels);
/** What stands in front of the numbers. */
const lines = async (page: Page) =>
  (await page.locator('[data-part=legend-row] > :first-child').allTextContents()).map((row) =>
    row.replaceAll('\u00a0', ' '),
  );
const marks = (page: Page) => menu(page).getByRole('menuitemradio', { checked: true });
const form = (page: Page) => page.getByRole('dialog');
/** Where the calendar begins. */
const day = (page: Page) => form(page).locator('[role=gridcell][tabindex="0"]');

async function askForDay(page: Page): Promise<void> {
  await openWith(page, scaleButton(page));
  await item(page, 'From the start of a day').press('Enter');
  await expect(day(page)).toBeFocused();
}

test('with the keyboard only: percent, then a day', async ({ page }) => {
  await setToday(page, '2026-03-13');
  await mountScales(page);
  await openWith(page, scaleButton(page));
  for (let i = 0; i < 3; i++) {
    await page.keyboard.press('ArrowDown');
  }
  await expect(item(page, 'Percent')).toBeFocused();
  await page.keyboard.press('Enter');
  await nextFrame(page);
  expect(await labels(page)).toBe('percent');
  await expect(scaleButton(page)).toBeFocused();
  await page.keyboard.press('Enter');
  await page.keyboard.press('End');
  await page.keyboard.press('Enter');
  await expect(form(page)).toHaveAccessibleName('From the start of a day');
  // Today has the focus. Three days earlier, and a week.
  await expect(day(page)).toBeFocused();
  for (const key of ['ArrowLeft', 'ArrowLeft', 'ArrowLeft', 'ArrowUp']) {
    await page.keyboard.press(key);
  }
  expect(await saved(page)).toEqual([PERCENT]);
  await page.keyboard.press('Enter');
  await nextFrame(page);
  await expect(form(page)).toHaveCount(0);
  await expect(scaleButton(page)).toBeFocused();
  expect([await lines(page), await saved(page)]).toEqual([
    ['% since the close of Mar 2, 2026'],
    [PERCENT, { ...PERCENT, since: '2026-03-03' }],
  ]);
});

test('the items and their marks', async ({ page }) => {
  await mountScales(page);
  await openWith(page, scaleButton(page));
  await expect(marks(page)).toHaveText(['Linear', 'Price']);
  await item(page, 'Percent').click();
  await openWith(page, scaleButton(page));
  await expect(menu(page)).toMatchAriaSnapshot(`
    - menu "Price scale":
      - group:
        - menuitemradio "Linear" [checked]
        - menuitemradio "Logarithmic"
      - separator
      - group "Shown as":
        - text: Shown as
        - menuitemradio "Price"
        - menuitemradio "Percent" [checked]
        - menuitemradio "Index 100"
      - separator
      - group:
        - menuitemradio "From the first visible bar" [checked]
        - menuitemradio "From the start of a day"
  `);
});

test('the picked day in its item in both languages, and the way back to the first visible bar', async ({ page }) => {
  await mountScales(page, { initial: AT });
  await openWith(page, scaleButton(page));
  await expect(marks(page)).toHaveText(['Linear', 'Percent', 'From the start of Mar 12, 2026']);
  await setLook(page, { polish: true });
  await expect(marks(page)).toHaveText(['Liniowa', 'Procenty', 'Od początku dnia 12 mar 2026']);
  await setLook(page, { polish: false });
  // The day waits while the axis writes prices, and can be taken back then too.
  await item(page, 'Price').click();
  await openWith(page, scaleButton(page));
  await expect(marks(page)).toHaveText(['Linear', 'Price', 'From the start of Mar 12, 2026']);
  await item(page, 'From the first visible bar').click();
  await openWith(page, scaleButton(page));
  await expect(marks(page)).toHaveText(['Linear', 'Price']);
  expect(await saved(page)).toEqual([
    { ...AT, labels: 'price' },
    { ...PERCENT, labels: 'price' },
  ]);
});

test('the form begins with the picked day, and Escape or a press outside changes nothing', async ({ page }) => {
  await mountScales(page, { initial: AT });
  const openForm = async () => {
    await openWith(page, scaleButton(page));
    await item(page, 'From the start of Mar 12, 2026').press('Enter');
    await expect(day(page)).toHaveAccessibleName('Thursday, March 12, 2026');
    await expect(day(page)).toBeFocused();
  };
  await openForm();
  await page.keyboard.press('Escape');
  await expect(form(page)).toHaveCount(0);
  await expect(scaleButton(page)).toBeFocused();
  await openForm();
  await page.locator('canvas[data-layer=overlay]').click({ position: { x: 100, y: 250 } });
  await expect(form(page)).toHaveCount(0);
  await openForm();
  await scaleButton(page).click();
  await expect(menu(page)).toBeVisible();
  await expect(form(page)).toHaveCount(0);
  expect(await saved(page)).toEqual([]);
});

test.describe('the button in both languages', () => {
  test.use({ hasTouch: true, viewport: { width: 1280, height: 700 } });

  for (const width of [1240, 390]) {
    test(`${width} px`, async ({ page }) => {
      if (width < 400) {
        await page.setViewportSize({ width: 406, height: 700 });
      }
      await mountScales(page, { width, others: true, initial: PERCENT });
      const looks = [
        [{ scale: 'linear' }, '%', 'Percent', 'Procenty'],
        [{ scale: 'logarithmic' }, 'Log %', 'Logarithmic, percent', 'Logarytmiczna, procenty'],
        [{ scale: 'linear', labels: 'index' }, 'Index', 'Index', 'Indeks'],
        [{ scale: 'logarithmic' }, 'Index', 'Logarithmic, index', 'Logarytmiczna, indeks'],
      ] as const;
      for (const [choice, caption, english, polish] of looks) {
        await page.evaluate((choice) => window.scaleApi.use(choice), choice);
        await setLook(page, { polish: false });
        await expect(button(page, `Price scale: ${english}`)).toHaveText(caption);
        await setLook(page, { polish: true });
        await expect(button(page, `Skala cen: ${polish}`)).toHaveText(caption === 'Index' ? 'Indeks' : caption);
        expect((await scaleButton(page).boundingBox())!.width).toBeGreaterThanOrEqual(36);
      }
      await scaleButton(page).tap();
      expect(await isInside(page, 'menu')).toBe(true);
      expect((await item(page, 'Od początku wybranego dnia').boundingBox())!.height).toBeGreaterThanOrEqual(44);
      await item(page, 'Od początku wybranego dnia').tap();
      expect(await isInside(page, 'dialog')).toBe(true);
      const today = form(page).getByRole('button', { name: 'Dzisiaj' });
      for (const part of [day(page), today]) {
        expect((await part.boundingBox())!.height).toBeGreaterThanOrEqual(44);
      }
      // Its texts are those of the language that it was opened in.
      await setLook(page, { polish: false });
      await expect(form(page)).toHaveCount(0);
      await expect(scaleButton(page)).toBeFocused();
    });
  }
});

test('no percentage since a close below 0: the button says Linear, and Percent stays checked', async ({ page }) => {
  await mountScales(page, { symbol: 'OIL', initial: { labels: 'percent', since: '2020-04-21' } });
  expect([await labels(page), await lines(page)]).toEqual([
    'price',
    ['No percentage: at or below 0 at the close of Apr 20, 2020'],
  ]);
  await expect(button(page, 'Price scale: Linear')).toHaveText('Linear');
  await openWith(page, scaleButton(page));
  await expect(marks(page)).toHaveText(['Linear', 'Percent', 'From the start of Apr 21, 2020']);
  expect(await saved(page)).toEqual([]);
});

test('percent next to another symbol: Price is off and says why', async ({ page }) => {
  await mountScales(page, { percentAfter: true });
  await expect(button(page, 'Price scale: Percent')).toHaveText('%');
  await openWith(page, scaleButton(page));
  await expect(marks(page)).toHaveText(['Linear', 'Percent', 'From the first visible bar']);
  await expect(item(page, 'Price')).toHaveAttribute('aria-disabled', 'true');
  await expect(item(page, 'Price')).toContainText('Not while comparing');
  await item(page, 'Price').press('Enter');
  expect([await page.evaluate(() => window.scaleApi.now.labels), await saved(page)]).toEqual(['price', []]);
});

test('a day that loads can be taken back', async ({ page }) => {
  await mountScales(page, { waits: true, barWidth: 40, initial: { ...PERCENT, since: '2025-10-15' } });
  expect([await labels(page), await lines(page)]).toEqual(['price', ['Loading back to Oct 15, 2025']]);
  await openWith(page, scaleButton(page));
  await expect(marks(page)).toHaveText(['Linear', 'Percent', 'From the start of Oct 15, 2025']);
  await item(page, 'From the first visible bar').click();
  await nextFrame(page);
  expect([await labels(page), await saved(page)]).toEqual(['percent', [PERCENT]]);
});

test('saved and loaded again: percent since that day, and nobody is told', async ({ page }) => {
  await setToday(page, DAY);
  await mountScales(page);
  await openWith(page, scaleButton(page));
  await item(page, 'Percent').click();
  await askForDay(page);
  await page.keyboard.press('Enter');
  const choice = JSON.parse(await page.evaluate(() => JSON.stringify(window.savedScales.at(-1)))) as ScaleChoice;
  expect(choice).toEqual(AT);
  await mountScales(page, { initial: choice });
  const heard = await page.evaluate(() =>
    window.states.filter(({ status }) => status === 'ready').map(({ priceLabels }) => priceLabels),
  );
  expect(new Set(heard)).toEqual(new Set(['percent']));
  expect([await lines(page), await saved(page)]).toEqual([['% since the close of Mar 11, 2026'], []]);
});

test('the button goes while the form is open: the form too, and the chart has the focus', async ({ page }) => {
  await mountScales(page, { initial: PERCENT });
  const ends = [
    () => window.scaleApi.update({ controls: false }),
    () => window.scaleApi.update({ place: 'top' }),
    () => window.chart.chart.update({ modules: [] }),
  ];
  for (const end of ends) {
    await page.evaluate(() => window.scaleApi.update({ controls: true, place: 'end' }));
    await askForDay(page);
    await page.evaluate(end);
    await expect(form(page)).toHaveCount(0);
    await expect(chartRoot(page)).toBeFocused();
  }
  expect(await errors(page)).toEqual([]);
});
