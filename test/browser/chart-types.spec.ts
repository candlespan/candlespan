// The menu with the types of a chart, and that a chart with another type says the same.
import { expect, test, type Page } from '@playwright/test';
import { dark } from '../../src/default-theme.ts';
import type { AnyModule } from '../../src/module-types.ts';
import { colored, nextFrame, open } from './chart-setup.ts';
import { mountTypes, pickType, readings, shownType, typeButton } from './chart-types-setup.ts';
import { chartRoot, isInside, setLook } from './indicators-setup.ts';
import { countObservers, item, menu, observers, openWith } from './menu-setup.ts';
import { errors, rows } from './modules-setup.ts';

const saved = (page: Page) => page.evaluate(() => window.savedTypes);
const row = (page: Page) => page.locator('[data-part=top-row]');
const DOTS = { available: ['candles', 'line', 'acme/dots'], initial: 'acme/dots', dotsFail: true };

test('fixed by the page: no button, and it is there again after that', async ({ page }) => {
  await mountTypes(page);
  const fix = (fixed: string[]) =>
    page.evaluate((fixed) => window.chart.chart.update({ fixed: fixed as never }), fixed);
  await fix(['chartType.now']);
  await expect(typeButton(page)).toHaveCount(0);
  await fix([]);
  await expect(typeButton(page)).toBeVisible();
});

test('the list: roles, order and the mark', async ({ page }) => {
  await mountTypes(page);
  await typeButton(page).click();
  await expect(menu(page)).toMatchAriaSnapshot(`
    - menu "Chart type":
      - menuitemradio "Candles" [checked]
      - menuitemradio "Bars"
      - menuitemradio "Line"
  `);
  await item(page, 'Bars').click();
  await expect(menu(page)).toHaveCount(0);
  await nextFrame(page);
  expect([await shownType(page), await saved(page)]).toEqual(['bars', [{ id: 'bars' }]]);
  await typeButton(page).click();
  await expect(menu(page).getByRole('menuitemradio', { checked: true })).toHaveText('Bars');
  // The one that is there already.
  await item(page, 'Bars').click();
  expect(await saved(page)).toHaveLength(1);
});

test('with the keyboard only', async ({ page }) => {
  await mountTypes(page);
  // The line of the last price has the color of a candle.
  await page.evaluate(() => window.chart.chart.update({ lastPrice: false }));
  await nextFrame(page);
  expect(await colored(page, dark.up)).toBeGreaterThan(100);
  await openWith(page, typeButton(page));
  for (const key of ['ArrowDown', 'ArrowDown', 'Enter']) {
    await page.keyboard.press(key);
  }
  await nextFrame(page);
  expect([await shownType(page), await colored(page, dark.up)]).toEqual(['line', 0]);
  await expect(typeButton(page)).toBeFocused();
});

test('the name of the button says the type, in English and in Polish, also while the list is open', async ({
  page,
}) => {
  await mountTypes(page, { initial: 'line' });
  await expect(page.getByRole('button', { name: 'Chart type: Line', exact: true })).toBeVisible();
  await openWith(page, typeButton(page));
  await expect(item(page, 'Line')).toBeFocused();
  await setLook(page, { polish: true });
  await expect(page.getByRole('button', { name: 'Typ wykresu: Linia', exact: true })).toBeVisible();
  await expect(page.getByRole('menu', { name: 'Typ wykresu' }).getByRole('menuitemradio')).toHaveText([
    'Świece',
    'Słupki',
    'Linia',
  ]);
  await expect(item(page, 'Linia')).toBeFocused();
});

test.describe('a phone', () => {
  test.use({ hasTouch: true, viewport: { width: 406, height: 700 } });

  test('390 px: only the icon, the dock and the list are inside of the chart', async ({ page }) => {
    await mountTypes(page, { width: 390, initial: 'line' });
    const { width, height } = (await typeButton(page).boundingBox())!;
    expect([width, height]).toEqual([48, 48]);
    await expect(typeButton(page).getByText('Line')).toHaveCount(0);
    await typeButton(page).tap();
    expect(await isInside(page, 'menu')).toBe(true);
    expect((await item(page, 'Bars').boundingBox())!.height).toBe(44);
    await item(page, 'Bars').tap();
    await expect(page.getByRole('button', { name: 'Chart type: Bars', exact: true })).toBeVisible();
  });
});

test('a saved type that throws: the page loads, the item says why, and Line can be picked', async ({ page }) => {
  await mountTypes(page, DOTS);
  // What is shown stands on the button, and what was chosen has the mark.
  await expect(typeButton(page)).toHaveAccessibleName('Chart type: Candles');
  expect([await shownType(page), await rows(page)]).toEqual(['candles', expect.arrayContaining(['Dots: error'])]);
  await typeButton(page).click();
  await expect(
    menu(page).getByRole('menuitemradio', { name: 'Dots Dots: error', checked: true, disabled: true }),
  ).toHaveCount(1);
  await item(page, 'Line').click();
  await nextFrame(page);
  expect([await shownType(page), await saved(page)]).toEqual(['line', [{ id: 'line' }]]);
  await expect(typeButton(page)).toHaveAccessibleName('Chart type: Line');
  expect(await rows(page)).not.toContain('Dots: error');
  expect(await errors(page)).toEqual(['module-error Module "chartType": Chart type "acme/dots" failed: boom']);
});

test('a type that has failed cannot be picked, until an update gives it a new try', async ({ page }) => {
  await mountTypes(page, DOTS);
  await pickType(page, 'Line');
  await typeButton(page).click();
  // Playwright itself would wait until the item is on.
  await item(page, 'Dots').click({ force: true });
  await expect(menu(page)).toBeVisible();
  expect(await saved(page)).toHaveLength(1);
  await page.evaluate(() => {
    window.dotsFail = false;
    window.typesApi.update({});
  });
  await expect(menu(page).getByRole('menuitemradio', { name: 'Dots', exact: true, disabled: false })).toHaveCount(1);
  await item(page, 'Dots').click();
  await nextFrame(page);
  expect(await shownType(page)).toBe('acme/dots');
});

test('one type, or controls: false: no button and no row', async ({ page }) => {
  for (const setup of [{ available: ['line'] }, { controls: false }]) {
    await mountTypes(page, setup);
    await expect(typeButton(page)).toHaveCount(0);
    await expect(row(page)).toHaveCount(0);
  }
  await page.evaluate(() => window.typesApi.update({ controls: undefined }));
  await expect(typeButton(page)).toHaveAccessibleName('Chart type: Candles');
  await page.evaluate(() => window.typesApi.update({ available: [window.harness.chartTypes.bars] }));
  await expect(row(page)).toHaveCount(0);
  await nextFrame(page);
  expect(await shownType(page)).toBe('bars');
});

test('a list without the picked type for a while: the button follows, and the pick comes back', async ({ page }) => {
  await mountTypes(page);
  await pickType(page, 'Line');
  const offer = (...names: ('candles' | 'bars' | 'line')[]) =>
    page.evaluate(
      (names) => window.typesApi.update({ available: names.map((name) => window.harness.chartTypes[name]) }),
      names,
    );
  await offer('bars', 'candles');
  await expect(typeButton(page)).toHaveAccessibleName('Chart type: Bars');
  await nextFrame(page);
  expect(await shownType(page)).toBe('bars');
  await offer('candles', 'bars', 'line');
  await expect(typeButton(page)).toHaveAccessibleName('Chart type: Line');
  await nextFrame(page);
  expect([await shownType(page), await saved(page)]).toEqual([
    'line',
    [{ id: 'line' }, { id: 'bars' }, { id: 'line' }],
  ]);
  await typeButton(page).click();
  await expect(menu(page).getByRole('menuitemradio', { checked: true })).toHaveText('Line');
});

test('controls: false while the focus is in the list gives it to the chart, and so does the end of the module', async ({
  page,
}) => {
  await countObservers(page);
  for (const end of ['menu', 'module']) {
    await mountTypes(page, { controls: false });
    const before = await observers(page);
    await page.evaluate(() => window.typesApi.update({ controls: true }));
    await openWith(page, typeButton(page));
    await expect(item(page, 'Candles')).toBeFocused();
    // Of the button, and of the width that decides whether that is in the dock.
    expect(await observers(page)).toBe(before + 2);
    await page.evaluate((end) => {
      if (end === 'menu') {
        window.typesApi.update({ controls: false });
      } else {
        window.chart.chart.update({ modules: [] });
      }
    }, end);
    await expect(chartRoot(page)).toBeFocused();
    await expect(row(page)).toHaveCount(0);
    expect([await observers(page), await errors(page)]).toEqual([before, []]);
  }
});

test('a type that fails after the module has left makes no button', async ({ page }) => {
  await countObservers(page);
  await mountTypes(page, { ...DOTS, dotsFail: false });
  await page.evaluate(() => {
    window.dotsEnd = new Promise((_, reject) => Object.assign(window, { fail: () => reject(new Error('boom')) }));
    window.typesApi.update({ lineWidth: 3 }); // draws once more
  });
  await nextFrame(page);
  await page.evaluate(() => window.chart.chart.update({ modules: [] }));
  const before = await observers(page);
  await page.evaluate(() => (window as unknown as { fail(): void }).fail());
  await nextFrame(page);
  expect([await observers(page), await errors(page)]).toEqual([before, []]);
});

test('a page that shows the button only while the chart has the focus gets one, and none after it', async ({
  page,
}) => {
  await mountTypes(page, { controls: false });
  // What comes above the chart moves it in the page, which takes the focus from it for a moment.
  await page.evaluate(() => {
    const { box } = window.chart;
    box.addEventListener('focusin', () => window.typesApi.update({ controls: true }));
    box.addEventListener('focusout', () => window.typesApi.update({ controls: false }));
  });
  await chartRoot(page).focus();
  await expect(typeButton(page)).toHaveCount(1);
  await chartRoot(page).blur();
  await expect(typeButton(page)).toHaveCount(0);
});

test('a page that wants the button back while it goes gets one', async ({ page }) => {
  await mountTypes(page);
  await typeButton(page).focus();
  // The button that goes gives the focus to the chart.
  await page.evaluate(() => {
    window.chart.box.addEventListener('focusin', () => window.typesApi.update({ controls: true }), { once: true });
    window.typesApi.update({ controls: false });
  });
  await expect(typeButton(page)).toHaveCount(1);
  await page.evaluate(() => window.typesApi.update({ controls: false }));
  await expect(typeButton(page)).toHaveCount(0);
});

/** A chart whose types are loaded when the page calls window.arrive. Without it their code cannot be loaded. */
async function mountLater(page: Page): Promise<void> {
  await open(page);
  await page.evaluate(() => {
    const { harness } = window;
    const { candles, chartType, line } = harness.chartTypes;
    const load = () =>
      new Promise<AnyModule>((resolve, reject) => {
        const arrive = () => resolve(chartType({ available: [candles, line], initial: 'line' }));
        Object.assign(window, { arrive, fail: () => reject(new Error('404')) });
      });
    window.states = [];
    const chart = {
      modules: [{ title: 'Chart type', load }],
      onChange: (state: (typeof window.states)[number]) => window.states.push(state),
    };
    window.chart = harness.mount({ chart });
  });
  await expect.poll(() => page.evaluate(() => window.chart.chart.state.status)).toBe('ready');
  await nextFrame(page);
}

/** Every type that the chart has told of, one after the other. */
const heard = (page: Page) =>
  page.evaluate(() => window.states.map(({ chartType }) => chartType).filter((type, i, all) => type !== all[i - 1]));

test('loaded later: "Chart type: loading" and candles, then once the line', async ({ page }) => {
  await mountLater(page);
  expect([await rows(page), await heard(page)]).toEqual([['Chart type: loading'], ['candles']]);
  await page.evaluate(() => (window as unknown as { arrive(): void }).arrive());
  await nextFrame(page);
  expect([await rows(page), await heard(page)]).toEqual([[], ['candles', 'line']]);
  await expect(typeButton(page)).toHaveAccessibleName('Chart type: Line');
});

test('the module cannot be loaded: "Chart type: error" and candles', async ({ page }) => {
  await mountLater(page);
  await page.evaluate(() => (window as unknown as { fail(): void }).fail());
  await nextFrame(page);
  expect([await rows(page), await heard(page), await shownType(page)]).toEqual([
    ['Chart type: error'],
    ['candles'],
    'candles',
  ]);
});

test('legend, accessible name and axis are the same with candles, bars and line', async ({ page }) => {
  await mountTypes(page);
  const all = async () => {
    const seen = [];
    for (const name of ['Bars', 'Line', 'Candles']) {
      await pickType(page, name);
      seen.push(await readings(page));
    }
    return seen;
  };
  const [candles, before] = [await readings(page), await all()];
  // Prices, volume and SMA, then at least three prices and two times on the axes.
  expect(candles.legend).toHaveLength(3);
  expect(candles.axis.length).toBeGreaterThan(5);
  expect(before).toEqual([candles, candles, candles]);
  await page.evaluate(() => {
    const last = window.harness.generateBars(120, { step: 86_400_000 }).at(-1)!;
    window.chart.feed.emit({ ...last, close: last.close + 0.37, high: last.high + 5 });
  });
  await nextFrame(page);
  const [live, after] = [await readings(page), await all()];
  for (const part of ['name', 'legend', 'axis'] as const) {
    expect(live[part]).not.toEqual(candles[part]);
  }
  expect(after).toEqual([live, live, live]);
});

test('under a strict Content Security Policy', async ({ page }) => {
  await page.goto('/test/browser/csp.html?modules');
  await page.waitForFunction(() => document.body.dataset.drawn === 'true');
  await openWith(page, typeButton(page));
  await expect(menu(page)).toHaveCSS('position', 'absolute');
  await item(page, 'Bars').click();
  await expect(typeButton(page)).toHaveAccessibleName('Chart type: Bars');
  expect(await page.evaluate(() => document.body.dataset.violations ?? '')).toBe('');
});
