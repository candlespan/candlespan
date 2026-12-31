// The calendar of the price scale's "From the start of a day". The dialog around it is that of value-form.spec.ts.
import { expect, test, type Page } from '@playwright/test';
import { nextFrame, pressAtClock } from './chart-setup.ts';
import { giveFinger, resize } from './finger-setup.ts';
import { chartRoot, isInside, setLook } from './indicators-setup.ts';
import { item, openWith, scaleButton } from './menu-setup.ts';
import { mountScales, saved, setToday } from './scales-setup.ts';

const DAY = '2026-03-12';
const AT = { scale: 'linear', labels: 'percent', since: DAY } as const;

const dialog = (page: Page) => page.getByRole('dialog');
const cell = (page: Page, name: string) => dialog(page).getByRole('gridcell', { name, exact: true });
const button = (page: Page, name: string) => dialog(page).getByRole('button', { name, exact: true });
const heads = (page: Page) => dialog(page).getByRole('columnheader').allTextContents();
const picked = async (page: Page) => (await saved(page)).map(({ since }) => since);

test.beforeEach(({ page }) => setToday(page, '2026-03-20'));

async function openCalendar(page: Page, label = 'From the start of Mar 12, 2026'): Promise<void> {
  await openWith(page, scaleButton(page));
  await item(page, label).press('Enter');
  await expect(dialog(page).getByRole('grid')).toBeVisible();
}

/** For half a second after it has opened no press counts. */
const wait = (page: Page) => page.waitForTimeout(550);

test('what it shows: the picked day, today, and what cannot be picked', async ({ page }) => {
  await mountScales(page, { initial: AT });
  await openCalendar(page);
  await expect(cell(page, 'Thursday, March 12, 2026')).toBeFocused();
  await expect(dialog(page).getByRole('gridcell', { selected: true })).toHaveText(['12']);
  await expect(dialog(page).locator('[aria-current=date]')).toHaveText(['20']);
  await expect(dialog(page).getByRole('grid')).toHaveAccessibleName('March 2026');
  expect(await heads(page)).toEqual(['S', 'M', 'T', 'W', 'T', 'F', 'S']);
  await expect(dialog(page).getByRole('columnheader').first()).toHaveAccessibleName('Sunday');
  await expect(dialog(page).getByRole('row')).toHaveCount(7);
  await expect(button(page, 'Later')).toHaveAttribute('aria-disabled', 'true');
  await wait(page);
  // Tomorrow, and a page that has nothing.
  for (const each of [cell(page, 'Saturday, March 21, 2026'), button(page, 'Later')]) {
    await each.click({ force: true });
  }
  await expect(dialog(page).getByRole('grid')).toHaveAccessibleName('March 2026');
  expect(await picked(page)).toEqual([]);
  await cell(page, 'Tuesday, March 3, 2026').click();
  await expect(dialog(page)).toHaveCount(0);
  await expect(scaleButton(page)).toBeFocused();
  expect(await picked(page)).toEqual(['2026-03-03']);
});

test('Tab leads on, and the calendar goes', async ({ page, browserName }) => {
  await mountScales(page, { initial: AT });
  await openCalendar(page);
  // The grid is the last thing in it.
  await page.keyboard.press(browserName === 'webkit' ? 'Alt+Tab' : 'Tab');
  await expect(dialog(page)).toHaveCount(0);
  await openCalendar(page);
  await chartRoot(page).focus();
  await expect(dialog(page)).toHaveCount(0);
  await expect(chartRoot(page)).toBeFocused();
});

test('in Japanese the names are those of the language', async ({ page }) => {
  await mountScales(page, { initial: AT, locale: 'ja-JP' });
  await openWith(page, scaleButton(page));
  await page.getByRole('menuitemradio', { name: /^From the start of/ }).press('Enter');
  await expect(dialog(page).getByRole('grid')).toHaveAccessibleName('2026年3月');
  // Not every browser writes the space.
  await expect(dialog(page).getByRole('gridcell', { name: /^2026年3月12日 ?木曜日$/ })).toBeVisible();
});

test('a day years ago with the mouse, and today', async ({ page }) => {
  await mountScales(page, { initial: AT });
  /** Not with the clock, because on a slow machine a double click takes longer than half a second. */
  const pressIn = async (milliseconds: number) =>
    pressAtClock(page, (await page.evaluate(() => performance.now())) + milliseconds);
  await openCalendar(page);
  await wait(page);
  await button(page, 'March 2026').click();
  await expect(dialog(page).getByRole('gridcell')).toHaveCount(12);
  await expect(cell(page, 'April 2026')).toHaveAttribute('aria-disabled', 'true');
  await button(page, '2026').click();
  await expect(dialog(page).getByRole('grid')).toHaveAccessibleName('2007 – 2026');
  await button(page, 'Earlier').click();
  await expect(dialog(page).getByRole('grid')).toHaveAccessibleName('1987 – 2006');
  await button(page, 'Later').click();
  await cell(page, '2017').click();
  await expect(cell(page, 'March 2017')).toBeFocused();
  // The second click of a double click comes to lie on a day.
  await pressIn(0);
  await cell(page, 'December 2017').dblclick();
  await expect(dialog(page).getByRole('grid')).toHaveAccessibleName('December 2017');
  expect(await picked(page)).toEqual([]);
  await pressIn(1000);
  await cell(page, 'Sunday, December 17, 2017').click();
  expect(await picked(page)).toEqual(['2017-12-17']);
  await openCalendar(page, 'From the start of Dec 17, 2017');
  await pressIn(1000);
  await button(page, 'Today').click();
  expect(await picked(page)).toEqual(['2017-12-17', '2026-03-20']);
});

test('with the keyboard only', async ({ page }) => {
  await mountScales(page, { initial: AT });
  await openCalendar(page);
  for (const key of ['ArrowUp', 'ArrowUp', 'ArrowLeft']) {
    await page.keyboard.press(key);
  }
  await expect(cell(page, 'Wednesday, February 25, 2026')).toBeFocused();
  await expect(dialog(page).getByRole('grid')).toHaveAccessibleName('February 2026');
  // One cell can be reached with Tab.
  await expect(dialog(page).locator('[role=gridcell][tabindex="0"]')).toHaveCount(1);
  await page.keyboard.press('Shift+PageUp');
  await expect(cell(page, 'Tuesday, February 25, 2025')).toBeFocused();
  // Not after today.
  for (const key of ['Shift+PageDown', 'PageDown', 'End', 'ArrowDown']) {
    await page.keyboard.press(key);
  }
  await expect(cell(page, 'Friday, March 20, 2026')).toBeFocused();
  await page.keyboard.press('Home');
  await page.keyboard.press('Enter');
  await expect(dialog(page)).toHaveCount(0);
  await expect(scaleButton(page)).toBeFocused();
  expect(await picked(page)).toEqual(['2026-03-15']);
  await openCalendar(page, 'From the start of Mar 15, 2026');
  await page.keyboard.press('Escape');
  await expect(dialog(page)).toHaveCount(0);
  await expect(scaleButton(page)).toBeFocused();
  expect(await picked(page)).toEqual(['2026-03-15']);
});

test('in Polish: the week begins on Monday, and another language closes it', async ({ page }) => {
  await mountScales(page, { initial: AT, polish: true });
  await openCalendar(page, 'Od początku dnia 12 mar 2026');
  await expect(cell(page, 'czwartek, 12 marca 2026')).toBeFocused();
  await expect(dialog(page).getByRole('grid')).toHaveAccessibleName('marzec 2026');
  expect((await heads(page)).map((head) => head.toUpperCase())).toEqual(['P', 'W', 'Ś', 'C', 'P', 'S', 'N']);
  for (const name of ['Wcześniej', 'Później', 'Dzisiaj']) {
    await expect(button(page, name)).toBeVisible();
  }
  await setLook(page, { polish: false });
  await expect(dialog(page)).toHaveCount(0);
});

test('in a low chart it scrolls to the day that has the focus, and the page stays', async ({ page }) => {
  await setToday(page, '2026-03-31');
  await mountScales(page, { initial: { ...AT, since: '2026-03-30' } });
  await resize(page, 800, 260);
  const isSeen = () =>
    dialog(page).evaluate((box) => {
      const [around, own] = [box.getBoundingClientRect(), document.activeElement!.getBoundingClientRect()];
      return own.top >= around.top && own.bottom <= around.bottom + 1;
    });
  await openCalendar(page, 'From the start of Mar 30, 2026');
  await expect(cell(page, 'Monday, March 30, 2026')).toBeFocused();
  expect([await isSeen(), await page.evaluate(() => scrollY)]).toEqual([true, 0]);
  for (const key of ['ArrowDown', 'Home', 'PageUp', 'PageUp', 'ArrowDown', 'ArrowDown']) {
    await page.keyboard.press(key);
  }
  expect([await isSeen(), await isInside(page, 'dialog'), await page.evaluate(() => scrollY)]).toEqual([true, true, 0]);
});

test.describe('with a finger', () => {
  test.use({ hasTouch: true, viewport: { width: 406, height: 700 } });

  test('every day is 44 px high, and all of it is in the chart', async ({ page, browserName }) => {
    await giveFinger(page, browserName);
    await mountScales(page, { initial: AT, width: 390 });
    await scaleButton(page).tap();
    await item(page, 'From the start of Mar 12, 2026').tap();
    await nextFrame(page);
    expect(await isInside(page, 'dialog')).toBe(true);
    // Without scrolling, also in a chart that is only 500 px high.
    expect(await dialog(page).evaluate((box) => box.scrollHeight - box.clientHeight)).toBeLessThanOrEqual(0);
    const { width, height } = (await cell(page, 'Tuesday, March 3, 2026').boundingBox())!;
    expect(height).toBeGreaterThanOrEqual(44);
    expect(width).toBeGreaterThanOrEqual(44);
    await wait(page);
    await cell(page, 'Tuesday, March 3, 2026').tap();
    expect(await picked(page)).toEqual(['2026-03-03']);
  });
});

test('a browser without Temporal has its own date field', async ({ page }) => {
  await page.addInitScript(() => Reflect.deleteProperty(window, 'Temporal'));
  await mountScales(page, { initial: AT });
  await openWith(page, scaleButton(page));
  await item(page, 'From the start of Mar 12, 2026').press('Enter');
  const field = dialog(page).locator('input[type=date]');
  await expect(field).toHaveValue(DAY);
  await field.fill('');
  await button(page, 'Set').click();
  await expect(field).toHaveAccessibleDescription('Not a date');
  await field.fill('2026-03-03');
  await button(page, 'Set').click();
  expect(await picked(page)).toEqual(['2026-03-03']);
});
