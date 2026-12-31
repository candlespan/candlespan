// priceScale() on a chart: its button, and a logarithm over made-up prices. What the core does with one is in scale.spec.ts.
import { expect, test } from '@playwright/test';
import type { ScaleChoice } from '../../src/scales.ts';
import { control, nextFrame } from './chart-setup.ts';
import { readings } from './chart-types-setup.ts';
import { heightOf } from './hits-setup.ts';
import { chartRoot, isInside, setLook } from './indicators-setup.ts';
import { layout } from './input-setup.ts';
import { countObservers, item, menu, observers, openWith, scaleButton } from './menu-setup.ts';
import { errors, rows } from './modules-setup.ts';
import { scale } from './scale-setup.ts';
import { button, mountScales, row, saved } from './scales-setup.ts';

const LOGARITHMIC = { scale: 'logarithmic' } as const;
const CHOSEN = { scale: 'logarithmic', labels: 'price', since: null };
const LINEAR = { ...CHOSEN, scale: 'linear' };

test('fixed by the page: no button, and it is there again after that', async ({ page }) => {
  await mountScales(page);
  const fix = (fixed: string[]) =>
    page.evaluate((fixed) => window.chart.chart.update({ fixed: fixed as never }), fixed);
  await fix(['priceScale.now']);
  await expect(scaleButton(page)).toHaveCount(0);
  await fix([]);
  await expect(scaleButton(page)).toBeVisible();
});

test('Linear and Logarithmic, with the keyboard only', async ({ page }) => {
  await mountScales(page);
  for (const [now, key, after, legend] of [
    ['Linear', 'ArrowDown', 'logarithmic', ['Log']],
    ['Logarithmic', 'ArrowUp', 'linear', []],
  ] as const) {
    await openWith(page, scaleButton(page));
    await expect(menu(page)).toMatchAriaSnapshot(`
      - menu "Price scale":
        - group:
          - menuitemradio "Linear"
          - menuitemradio "Logarithmic"
        - separator
        - group "Shown as":
          - text: Shown as
          - menuitemradio "Price"
          - menuitemradio "Percent"
    `);
    await expect(menu(page).getByRole('menuitemradio', { checked: true })).toHaveText([now, 'Price']);
    await expect(item(page, now)).toBeFocused();
    await page.keyboard.press(key);
    await page.keyboard.press('Enter');
    await nextFrame(page);
    expect([await scale(page), await rows(page)]).toEqual([after, legend]);
    await expect(scaleButton(page)).toBeFocused();
  }
  expect(await saved(page)).toEqual([CHOSEN, LINEAR]);
});

test('the button says the scale, in English and in Polish, also while the list is open', async ({ page }) => {
  await mountScales(page);
  await expect(button(page, 'Price scale: Linear')).toHaveText('Linear');
  await page.evaluate(() => window.scaleApi.use({ scale: 'logarithmic' }));
  await expect(button(page, 'Price scale: Log')).toHaveText('Log');
  await openWith(page, scaleButton(page));
  await setLook(page, { polish: true });
  await expect(button(page, 'Skala cen: Log')).toHaveText('Log');
  await expect(page.getByRole('menu', { name: 'Skala cen' }).getByRole('menuitemradio')).toHaveText([
    'Liniowa',
    'Logarytmiczna',
    'Cena',
    'Procenty',
    'Indeks 100',
  ]);
  await expect(item(page, 'Logarytmiczna')).toBeFocused();
  await page.keyboard.press('ArrowUp');
  await page.keyboard.press('Enter');
  await expect(button(page, 'Skala cen: Liniowa')).toHaveText('Liniowa');
});

test.describe('a phone', () => {
  test.use({ hasTouch: true, viewport: { width: 406, height: 700 } });

  for (const [polish, name, caption, choice, log] of [
    [false, 'Price scale: Linear', 'Linear', 'Logarithmic', 'Price scale: Log'],
    [true, 'Skala cen: Liniowa', 'Liniowa', 'Logarytmiczna', 'Skala cen: Log'],
  ] as const) {
    test(`390 px, ${polish ? 'Polish' : 'English'}: the word and no icon, in the dock with the others`, async ({
      page,
    }) => {
      await mountScales(page, { width: 390, polish, others: true });
      const fits = async (name: string, caption: string) => {
        await expect(button(page, name)).toHaveText(caption);
        await expect(button(page, name).locator('svg')).toHaveCount(0);
        const { width, height } = (await button(page, name).boundingBox())!;
        expect(width).toBeGreaterThanOrEqual(36);
        expect([height, (await page.locator('[data-part=dock]').boundingBox())!.height]).toEqual([44, 66]);
        expect(
          await page.evaluate(() => document.documentElement.scrollWidth <= document.documentElement.clientWidth),
        ).toBe(true);
      };
      await fits(name, caption);
      await button(page, name).tap();
      expect(await isInside(page, 'menu')).toBe(true);
      expect((await item(page, choice).boundingBox())!.height).toBe(44);
      await item(page, choice).tap();
      await fits(log, 'Log');
    });
  }
});

test('oil in April 2020: the button says Linear while Logarithmic stays checked, and Log again when the axis has it', async ({
  page,
}) => {
  // The two days are right of the left edge only after scrolling back.
  await mountScales(page, { symbol: 'OIL', barWidth: 40, initial: LOGARITHMIC });
  const isShown = async (caption: string, text: string) => {
    await expect(scaleButton(page)).toHaveAccessibleName(`Price scale: ${caption}`);
    expect(await rows(page)).toEqual([text]);
    await scaleButton(page).click();
    await expect(menu(page).getByRole('menuitemradio', { name: 'Logarithmic', checked: true })).toHaveCount(1);
    await page.keyboard.press('Escape');
  };
  await isShown('Log', 'Log');
  await control(page, 'panBy', 700, 0);
  await isShown('Linear', 'Linear: OIL has a price near or below 0');
  expect([await scale(page), await page.evaluate(() => window.scaleApi.now)]).toEqual(['linear', CHOSEN]);
  await control(page, 'toLatest');
  await isShown('Log', 'Log');
  // A pick is about what was chosen, and not about what is shown.
  await control(page, 'panBy', 700, 0);
  expect(await saved(page)).toEqual([]);
  await scaleButton(page).click();
  await item(page, 'Linear').click();
  expect(await saved(page)).toEqual([LINEAR]);
  // The axis was linear before the pick too, so the chart has told the button nothing.
  await scaleButton(page).click();
  await expect(item(page, 'Logarithmic')).toHaveAttribute('aria-checked', 'false');
});

test('370 to 100,000 in one view: round prices, and the lowest bar can be seen', async ({ page }) => {
  await mountScales(page, { symbol: 'BTC', barWidth: 1, initial: LOGARITHMIC });
  const written = (await readings(page)).axis.filter((text) => /^[\d,]+\.\d\d$/.test(text));
  expect(written).toEqual(expect.arrayContaining(['1,000.00', '100,000.00']));
  for (const text of written) {
    expect(text.replace(/[,.]/g, '')).toMatch(/^[1235]0+$/);
  }
  const [{ ticks, height }] = (await layout(page)).panes as [Awaited<ReturnType<typeof layout>>['panes'][0]];
  const heights = await Promise.all(ticks.map((tick) => heightOf(page, tick)));
  expect(heights.length).toBeGreaterThan(5);
  for (let i = 1; i < heights.length; i++) {
    expect(heights[i - 1]! - heights[i]!).toBeGreaterThan(40 - 1e-6);
  }
  const [first] = await page.evaluate(() => window.harness.history.tenYears());
  const [low, high] = [await heightOf(page, first!.low), await heightOf(page, first!.high)];
  expect(low).toBeLessThan(height);
  expect(low - high).toBeGreaterThan(2);
});

test('the price under the crosshair is the price of the bar', async ({ page }) => {
  await mountScales(page, { symbol: 'BTC', initial: LOGARITHMIC });
  const last = await page.evaluate(() => window.harness.history.tenYears().at(-20)!);
  const x = await page.evaluate((time) => {
    const { drawn } = (
      window.chart.chart as unknown as {
        picture: { drawn: { frames: { x(index: number): number; bars: { time: number }[] }[] } };
      }
    ).picture;
    const { bars, x } = drawn.frames[0]!;
    return x(bars.findIndex((bar) => bar.time === time));
  }, last.time);
  await control(page, 'setCrosshair', { x, y: await heightOf(page, last.close) });
  const close = last.close.toLocaleString('en-US', { minimumFractionDigits: 2 });
  const { axis, legend } = await readings(page);
  // The label of the crosshair is the only one that is not round, besides the one of the last price.
  expect(axis).toContain(close);
  expect(legend[0]!.replaceAll('\u00a0', ' ')).toContain(`Close ${close}`);
});

test('saved and loaded again: logarithmic in the first frame with prices', async ({ page }) => {
  await mountScales(page, { symbol: 'BTC', barWidth: 1 });
  await scaleButton(page).click();
  await item(page, 'Logarithmic').click();
  const [choice] = JSON.parse(await page.evaluate(() => JSON.stringify(window.savedScales))) as ScaleChoice[];
  await mountScales(page, { symbol: 'BTC', barWidth: 1, initial: choice });
  const drawn = await page.evaluate(() => window.drawn);
  expect(drawn.length).toBeGreaterThan(0);
  for (const [top, middle, bottom] of drawn) {
    expect(middle! / Math.sqrt(top! * bottom!)).toBeCloseTo(1, 9);
  }
  expect([await rows(page), await saved(page)]).toEqual([['Log'], []]);
});

test('loaded later: "Price scale: loading", linear, then once logarithmic', async ({ page }) => {
  await mountScales(page, { later: true, initial: LOGARITHMIC });
  /** Every scale that the chart has told of, one after the other. */
  const heard = () =>
    page.evaluate(() => window.states.map(({ scale }) => scale).filter((scale, i, all) => scale !== all[i - 1]));
  expect([await rows(page), await heard()]).toEqual([['Price scale: loading'], ['linear']]);
  await expect(row(page)).toHaveCount(0);
  await page.evaluate(() => window.arrive());
  await nextFrame(page);
  expect([await rows(page), await heard()]).toEqual([['Log'], ['linear', 'logarithmic']]);
  await expect(button(page, 'Price scale: Log')).toHaveCount(1);
});

test('controls: false, an empty list or no module: no button, and set works without one', async ({ page }) => {
  await mountScales(page, { controls: false });
  await expect(row(page)).toHaveCount(0);
  await page.evaluate(() => window.scaleApi.use({ scale: 'logarithmic' }));
  await nextFrame(page);
  expect([await scale(page), await rows(page), await saved(page)]).toEqual(['logarithmic', ['Log'], [CHOSEN]]);
  await page.evaluate(() => window.scaleApi.update({ controls: undefined }));
  await expect(button(page, 'Price scale: Log')).toHaveCount(1);
  await page.evaluate(() => window.scaleApi.update({ available: [] }));
  await expect(row(page)).toHaveCount(0);
  await nextFrame(page);
  expect([await scale(page), await rows(page)]).toEqual(['linear', []]);
  await page.evaluate(() => window.scaleApi.update({ available: undefined }));
  // The choice of the trader was only not on offer.
  await expect(button(page, 'Price scale: Log')).toHaveCount(1);
  await nextFrame(page);
  expect([await scale(page), await rows(page)]).toEqual(['logarithmic', ['Log']]);
  await page.evaluate(() => window.chart.chart.update({ modules: [] }));
  await expect(row(page)).toHaveCount(0);
  expect(await errors(page)).toEqual([]);
});

test('the end of the module while the focus is in the list gives it to the chart, and leaves no observer', async ({
  page,
}) => {
  await countObservers(page);
  await mountScales(page, { controls: false });
  const before = await observers(page);
  await page.evaluate(() => window.scaleApi.update({ controls: true }));
  await openWith(page, scaleButton(page));
  await expect(item(page, 'Linear')).toBeFocused();
  // Of the button, and of the width that decides whether that is in the dock.
  expect(await observers(page)).toBe(before + 2);
  await page.evaluate(() => window.chart.chart.update({ modules: [] }));
  await expect(chartRoot(page)).toBeFocused();
  await expect(row(page)).toHaveCount(0);
  expect([await observers(page), await errors(page)]).toEqual([before, []]);
});

test('with legend: false the word Log is there', async ({ page }) => {
  await mountScales(page, { legend: false, initial: LOGARITHMIC });
  expect(await rows(page)).toEqual(['Log']);
  await expect(page.locator('[data-part=legend-row]')).toBeVisible();
});
