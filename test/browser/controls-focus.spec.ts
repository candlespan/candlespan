// Where the keyboard focus is, that it can be seen, and that it comes back when a popup closes.
import { expect, test, type Locator, type Page } from '@playwright/test';
import { nextFrame } from './chart-setup.ts';
import { css, form, legendButtons, mountControls, opener, openForm, search } from './controls-setup.ts';
import {
  button,
  chartRoot,
  form as settings,
  item,
  menuButton,
  mountIndicators,
  names,
  openForm as openSettings,
} from './indicators-setup.ts';
import { mountStudies } from './modules-setup.ts';
import { field, mountSearch } from './symbol-search-setup.ts';

/** The painted colors of what is 1 to 2 px outside of each side of a control. */
async function around(page: Page, control: Locator): Promise<string[]> {
  const { x, y, width, height } = (await control.boundingBox())!;
  // On whole pixels: the browsers round a clip in different ways.
  const clip = { x: Math.floor(x) - 4, y: Math.floor(y) - 4, width: width + 9, height: height + 9 };
  const png = (await page.screenshot({ clip, animations: 'disabled', scale: 'css' })).toString('base64');
  return page.evaluate(
    async ({ png, width, height }) => {
      const image = Object.assign(new Image(), { src: `data:image/png;base64,${png}` });
      await image.decode();
      const context = Object.assign(document.createElement('canvas'), {
        width: image.width,
        height: image.height,
      }).getContext('2d')!;
      context.drawImage(image, 0, 0);
      const [middle, center] = [4 + width / 2, 4 + height / 2];
      const places = [
        [middle, 2],
        [width + 5, center],
        [middle, height + 5],
        [2, center],
      ] as const;
      return places.map(([x, y]) => [...context.getImageData(x, y, 1, 1).data].join());
    },
    { png, width, height },
  );
}

test('the mark of the focus is whole on the buttons in the legend of every pane', async ({ page }) => {
  await mountControls(page);
  // Settings and Remove, in the main pane and in one of its own.
  const main = page.locator('[data-part=legend-row]', { hasText: 'SMA' }).locator('[data-part=legend-action]');
  for (const [i, control] of [
    main.nth(0),
    main.nth(1),
    legendButtons(page).nth(0),
    legendButtons(page).nth(1),
  ].entries()) {
    await chartRoot(page).focus();
    const before = await around(page, control);
    await control.focus();
    const after = await around(page, control);
    expect(
      after.map((color, side) => color !== before[side]),
      `button ${i}`,
    ).toEqual([true, true, true, true]);
  }
});

test('prefers-contrast: more fills the mark of the focus, because the borders have its color already', async ({
  page,
}) => {
  await page.emulateMedia({ contrast: 'more' });
  await mountControls(page);
  const [ring, wrong] = ['rgb(180, 161, 255)', 'rgb(240, 105, 122)'];
  const mark = ['outline-style', 'outline-width', 'outline-color'];
  for (const control of [opener(page), search(page), legendButtons(page).first()]) {
    await control.focus();
    expect(await css(control, ...mark)).toEqual(['solid', '3px', ring]);
  }
  await openForm(page);
  expect(await css(form(page).locator('input').first(), ...mark)).toEqual(['solid', '3px', wrong]);
  await page.emulateMedia({ contrast: 'no-preference' });
  await expect
    .poll(() => css(form(page).locator('input').first(), 'outline-color'))
    .toEqual(['rgba(240, 105, 122, 0.4)']);
});

test('while the settings are open, the button of their indicator is lit, and its row keeps its buttons', async ({
  page,
}) => {
  await mountIndicators(page, [{ id: 'rsi' }, { id: 'rsi', inputs: { length: 50 } }]);
  const look = () =>
    page
      .locator('[data-part=legend-action]')
      .evaluateAll((all) =>
        all.map((each) => [
          each.ariaExpanded === 'true',
          getComputedStyle(each).backgroundColor !== 'rgba(0, 0, 0, 0)',
          getComputedStyle(each.parentElement!).opacity,
        ]),
      );
  const [hidden, shown, lit] = [
    [false, false, '0'],
    [false, false, '1'],
    [true, true, '1'],
  ];
  const away = () => page.mouse.move(300, 300);
  expect(await look()).toEqual([hidden, hidden, hidden, hidden]);
  const row = (await page.getByText('RSI 50', { exact: true }).boundingBox())!;
  await page.mouse.move(row.x + 3, row.y + 5);
  await button(page, 'Settings of RSI 50').click();
  await away();
  expect(await look()).toEqual([hidden, hidden, lit, shown]);
  // The same after a change, which makes another picture of the legend.
  await settings(page).getByLabel('Length').fill('60');
  await nextFrame(page);
  expect(await look()).toEqual([hidden, hidden, lit, shown]);
  // The settings of the other one take its place, and nothing but that has to happen for it.
  await button(page, 'Settings of RSI 14').evaluate((each: HTMLElement) => each.click());
  expect(await look()).toEqual([lit, shown, hidden, hidden]);
  await settings(page).getByRole('button', { name: 'Close' }).click();
  await page.evaluate(() => (document.activeElement as HTMLElement).blur());
  expect(await look()).toEqual([hidden, hidden, hidden, hidden]);
});

test('the focus goes back to the button that opened the settings, also if its row was gone meanwhile or is in another pane now', async ({
  page,
}) => {
  const steps: Record<string, () => Promise<unknown>> = {
    'another symbol': () => page.evaluate(() => window.chart.chart.update({ symbol: 'MSFT' })),
    'another interval': () => page.evaluate(() => window.chart.chart.update({ interval: '1h' })),
    'the legend off and on': async () => {
      await page.evaluate(() => window.api.update({ legend: false }));
      await nextFrame(page);
      expect(await names(page)).toEqual([]);
      await page.evaluate(() => window.api.update({ legend: true }));
    },
    'a pane above it goes': () =>
      page.evaluate(() => window.api.remove(window.api.active.find(({ id }) => id === 'rsi')!)),
  };
  for (const [step, run] of Object.entries(steps)) {
    for (const name of ['SMA 20', 'MACD 12 26 9']) {
      await mountIndicators(page, [{ id: 'sma' }, { id: 'rsi' }, { id: 'macd' }]);
      await page.evaluate(() => {
        const { chart, harness } = window;
        const bars = harness.generateBars(120, { step: 86_400_000 });
        chart.feed.getBars = async ({ before }) => (before === undefined ? bars : []);
      });
      await openSettings(page, name);
      await run();
      await expect.poll(() => names(page)).toContain(name);
      await page.keyboard.press('Escape');
      const back = button(page, `Settings of ${name}`);
      await expect(back, `${step}, ${name}`).toBeFocused();
      // Not one of an old row that is only still in the page.
      await expect(back).toBeVisible();
    }
  }
});

test('a button with the focus keeps it when a pane above it goes or comes', async ({ page }) => {
  await mountIndicators(page, [{ id: 'rsi' }, { id: 'macd' }]);
  const remove = button(page, 'Remove MACD 12 26 9');
  await remove.focus();
  await page.evaluate(() => window.api.remove(window.api.active[0]!));
  expect(await names(page)).toEqual(['RSI 14 removed', 'MACD 12 26 9']);
  await expect(remove).toBeFocused();
  // Its row shows its buttons while one of them has the focus.
  expect(await remove.evaluate((each) => getComputedStyle(each.parentElement!).opacity)).toBe('1');
  await page.keyboard.press('Enter');
  expect(await names(page)).toEqual(['MACD 12 26 9 removed']);
  await expect(chartRoot(page)).toBeFocused();
});

test('a row that comes back has forgotten the mouse', async ({ page }) => {
  await mountIndicators(page, [{ id: 'rsi' }]);
  const control = button(page, 'Remove RSI 14');
  const row = (await page.getByText('RSI 14', { exact: true }).boundingBox())!;
  await page.mouse.move(row.x + 3, row.y + 5);
  await control.hover();
  await expect(control).not.toHaveCSS('background-color', 'rgba(0, 0, 0, 0)');
  await page.evaluate(() => window.api.update({ legend: false }));
  await nextFrame(page);
  await page.mouse.move(400, 300);
  await page.evaluate(() => window.api.update({ legend: true }));
  expect(await names(page)).toEqual(['RSI 14']);
  expect(await control.evaluate((each) => getComputedStyle(each.parentElement!).opacity)).toBe('0');
  await expect(control).toHaveCSS('background-color', 'rgba(0, 0, 0, 0)');
});

test('an element with the focus that leaves the row above the chart gives the focus to the chart', async ({ page }) => {
  await mountStudies(page);
  await page.evaluate(() => {
    const { chart } = window.studies[0]!.seen;
    const add = (id: string) => {
      const element = document.createElement('div');
      element.append(Object.assign(document.createElement('input'), { id }));
      return chart!.addElement('top', element);
    };
    Object.assign(window, { removals: [add('a'), add('b'), add('c')] });
  });
  const remove = (index: number) =>
    page.evaluate((index) => (window as unknown as { removals: (() => void)[] }).removals[index]!(), index);
  // Another one that goes takes nothing from the one with the focus.
  await page.locator('#b').focus();
  await remove(0);
  await expect(page.locator('#b')).toBeFocused();
  await remove(1);
  await expect(chartRoot(page)).toBeFocused();
  // The last one takes the row with it.
  await page.locator('#c').focus();
  await remove(2);
  await expect(page.locator('[data-part=top-row]')).toHaveCount(0);
  await expect(chartRoot(page)).toBeFocused();

  await mountSearch(page);
  await field(page).focus();
  await page.evaluate(() => window.chart.chart.update({ modules: [] }));
  await expect(field(page)).toHaveCount(0);
  await expect(chartRoot(page)).toBeFocused();
});

test('a press on the tip of a round corner of the menu is one outside of it', async ({ page }) => {
  await mountIndicators(page);
  await menuButton(page).click();
  await expect(item(page, 'SMA')).toBeVisible();
  const { x, y, height } = (await page.getByRole('menu').boundingBox())!;
  // On its own background it stays open.
  await page.mouse.click(x + 20, y + 2);
  await expect(page.getByRole('menu')).toBeVisible();
  await page.mouse.click(x + 1.5, y + height - 1.5);
  await expect(page.getByRole('menu')).toHaveCount(0);
  await expect(menuButton(page)).toHaveAttribute('aria-expanded', 'false');
});
