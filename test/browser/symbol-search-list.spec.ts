// The list of the symbol search: which matches it takes, moving through it, and its place.
import { expect, test, type Page } from '@playwright/test';
import { nextFrame } from './chart-setup.ts';
import { errors } from './modules-setup.ts';
import { answer, ask, field, find, list, matches, mountSearch, MSFT, symbol } from './symbol-search-setup.ts';

const many = (count: number) =>
  Array.from({ length: count }, (_, i) => ({ symbol: `S${i}`, description: `Symbol ${i}` }));
const highlighted = (page: Page) =>
  matches(page).evaluateAll((all) => all.findIndex((each) => each.ariaSelected === 'true'));

test('one symbol for two instruments: neither can be picked, and the page is told', async ({ page }) => {
  await mountSearch(page);
  await field(page).focus();
  const twice = [
    { symbol: 'AAPL', exchange: 'NASDAQ' },
    { symbol: 'AAPL', exchange: 'XETRA' },
  ];
  await answer(page, await ask(page, 'a'), [twice[0], MSFT, twice[1]]);
  await expect(matches(page)).toHaveText([/MSFT/]);
  await answer(page, await ask(page, 'b'), twice);
  await expect(list(page)).toHaveText('Search failed');
  const error = 'module-error Module "symbolSearch": different matches have the same "symbol": "AAPL"';
  expect(await errors(page)).toEqual([error, error]);
});

test('page down and page up go through the list and leave the page where it is', async ({ page }) => {
  await mountSearch(page);
  await page.evaluate(() => void (document.body.style.paddingBottom = '3000px'));
  await field(page).focus();
  await find(page, 'a', many(50));
  const press = async (key: string) => {
    await page.keyboard.press(key);
    return highlighted(page);
  };
  await page.keyboard.press('ArrowDown');
  const next = await press('PageDown');
  expect(next).toBeGreaterThan(2);
  // Nothing in between is skipped: the row that was highlighted, or the one after it, is still in sight.
  expect(
    await matches(page)
      .nth(1)
      .evaluate((row) => row.getBoundingClientRect().bottom > row.parentElement!.getBoundingClientRect().top),
  ).toBe(true);
  expect(await press('PageDown')).toBe(2 * next);
  expect(await press('PageUp')).toBe(next);
  expect(await press('PageUp')).toBe(0);
  expect(await press('PageUp')).toBe(0);
  for (let i = 0; i < 30; i++) {
    await page.keyboard.press('PageDown');
  }
  expect(await highlighted(page)).toBe(49);
  await nextFrame(page);
  expect(await page.evaluate(() => window.scrollY)).toBe(0);
  await page.keyboard.press('Enter');
  expect(await symbol(page)).toBe('S49');
  // Without a list the key is the page's.
  const prevented = await field(page).evaluate(
    (input) => !input.dispatchEvent(new KeyboardEvent('keydown', { key: 'PageDown', cancelable: true })),
  );
  expect(prevented).toBe(false);
});

test('page down skips nothing when the first row is lower than the others', async ({ page }) => {
  await mountSearch(page);
  await field(page).focus();
  await find(
    page,
    'S',
    Array.from({ length: 50 }, (_, i) => ({ symbol: `S${i}`, ...(i && { description: `Symbol ${i}` }) })),
  );
  await page.keyboard.press('ArrowDown');
  await page.keyboard.press('PageDown');
  const next = await highlighted(page);
  await page.keyboard.press('PageDown');
  // The row after the one that was highlighted, or an earlier one, is the first in sight.
  const seen = await matches(page)
    .nth(next + 1)
    .evaluate((row) => row.getBoundingClientRect().top - row.parentElement!.getBoundingClientRect().top);
  expect(seen).toBeGreaterThanOrEqual(-1);
});

test('with forced colors the highlight is an outline, which the browser keeps', async ({ page }) => {
  await page.emulateMedia({ forcedColors: 'active' });
  await mountSearch(page);
  await field(page).focus();
  await find(page, 'a');
  await page.keyboard.press('ArrowDown');
  await page.keyboard.press('ArrowDown');
  const outlines = await matches(page).evaluateAll((all) => all.map((each) => getComputedStyle(each).outlineStyle));
  expect(outlines).toEqual(['none', 'solid', 'none']);
  await expect(matches(page).nth(1)).toHaveCSS('outline-offset', '-1px'); // the list cuts off what is outside
});

/** How far the list sticks out of the chart on the left, the right and at the bottom, and its share of the width. */
const place = (page: Page) =>
  page.evaluate(() => {
    const chart = window.chart.box.getBoundingClientRect();
    const box = document.querySelector('[data-part=symbol-list]')!.getBoundingClientRect();
    return {
      out: Math.max(
        chart.left - box.left,
        box.right - chart.right,
        box.bottom - Math.min(chart.bottom, window.innerHeight),
      ),
      share: box.width / chart.width,
      height: box.height,
    };
  });

test('in the dock of a phone the list opens upwards over the chart, and nothing cuts it off', async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 700 });
  await mountSearch(page, { width: 390, height: 600 });
  await page.evaluate(() => window.searchApi.update({ place: 'end' }));
  await expect(page.locator('[data-part=dock]').getByRole('combobox')).toHaveCSS('height', '48px');
  await field(page).focus();
  await find(page, 'a', many(50));
  const [found, input] = [(await list(page).boundingBox())!, (await field(page).boundingBox())!];
  expect(found.height).toBe(320);
  expect(found.y + found.height).toBeCloseTo(input.y - 4, 0);
  expect(found.x).toBeGreaterThanOrEqual(0);
  expect(found.x + found.width).toBeLessThanOrEqual(390);
  await matches(page).first().click();
  await expect.poll(() => symbol(page)).not.toBe('NASDAQ:TSLA');
});

test('the list stays in the chart and the window when they change under it', async ({ page }) => {
  await page.setViewportSize({ width: 844, height: 600 });
  await mountSearch(page);
  await page.evaluate(() => {
    document.body.style.margin = '0';
    window.chart.box.style.width = '100%';
  });
  await field(page).focus();
  await find(page, 'a', many(50));
  expect((await place(page)).height).toBe(320);
  await page.setViewportSize({ width: 320, height: 600 });
  await expect.poll(async () => (await place(page)).out).toBeLessThanOrEqual(0);
  expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBe(320);
  await page.setViewportSize({ width: 320, height: 250 });
  await expect.poll(async () => (await place(page)).out).toBeLessThanOrEqual(0);
  await page.setViewportSize({ width: 844, height: 600 });
  await expect.poll(async () => (await place(page)).height).toBe(320);
  // Only the chart.
  await page.evaluate(() => void (window.chart.box.style.height = '200px'));
  await expect.poll(async () => (await place(page)).out).toBeLessThanOrEqual(0);
});

for (const [property, value] of [
  ['zoom', '1.25'],
  ['transform', 'scale(0.5)'],
] as const) {
  test(`${property}: ${value} around the chart leaves the list in it`, async ({ page }) => {
    // Low, so that the list has to end with the chart.
    await mountSearch(page, { width: 320, height: 300 });
    await page.evaluate(([property, value]) => document.body.style.setProperty(property, value), [
      property,
      value,
    ] as const);
    await field(page).focus();
    await find(page, 'a', many(50));
    const { out, share, height } = await place(page);
    expect(out).toBeLessThanOrEqual(0);
    expect(share).toBeCloseTo((320 - 16) / 320, 1);
    // All of the room under the field.
    const scale = Number(/[\d.]+/.exec(value)![0]);
    expect(height / scale).toBeGreaterThan(230);
  });
}
