// The list "More" of a narrow chart: what goes into it, and what a press there does.
import { expect, test, type Page } from '@playwright/test';
import type { AnyModule } from '../../src/module-types.ts';
import { nextFrame, open } from './chart-setup.ts';
import { errors } from './modules-setup.ts';

interface Setup {
  width?: number;
  polish?: boolean;
  /** Also the menu of the layouts, as the last one but `more`. */
  layouts?: boolean;
}

/** A closed market, and more buttons than a phone has room for. The page keeps what its own button was told in `window.pressed`. */
async function mount(page: Page, { width = 320, polish = false, layouts = false }: Setup = {}): Promise<void> {
  await open(page);
  await page.evaluate(
    ({ width, polish, layouts }) => {
      const { harness } = window;
      const { sma, ema, rsi, chartTypes, scales } = harness;
      const pressed: string[] = [];
      Object.assign(window, { pressed });
      const source = { info: () => ({ status: { state: 'halted' as const, reason: 'Volatility' } }) };
      const modules = [
        harness.language(polish ? harness.pl : { locale: 'en-US' }),
        harness.intervalMenu(),
        harness.indicators({ available: [sma, ema, rsi], initial: [{ id: 'sma' }], controls: true }),
        chartTypes.chartType({ available: [chartTypes.candles, chartTypes.line] }),
        scales.priceScale(),
        harness.customButton({ name: 'buy', label: 'Buy', look: 'primary', onPress: () => void pressed.push('Buy') }),
        harness.marketInfo({ source }),
        harness.navigation(),
        harness.customButton({ name: 'help', label: 'Help', onPress: () => void pressed.push('Help') }),
        ...(layouts
          ? [harness.layouts({ store: harness.layoutStore({ here: harness.localLayouts('ann') }), chart: 'main' })]
          : []),
        harness.more(),
      ] as AnyModule[];
      window.chart = harness.mount({
        width,
        height: 640,
        bare: true,
        bars: 300,
        chart: { timezone: 'Etc/UTC', modules },
      });
    },
    { width, polish, layouts },
  );
  await expect(page.locator('[data-part=legend]')).toContainText(/\d/);
  await nextFrame(page);
  await nextFrame(page);
}

const more = (page: Page) => page.getByRole('button', { name: /^(More|Więcej)$/ });
const items = (page: Page) => page.getByRole('menuitem');
const item = (page: Page, name: string | RegExp) => page.getByRole('menuitem', { name });
/** Whether the line under the chart has to be pushed, and what stands in it, from left to right. */
const dock = (page: Page) =>
  page.locator('[data-part=dock]').evaluate((dock) => {
    const line = dock.firstElementChild!;
    const buttons = [...line.querySelectorAll('button')].filter((each) => each.getClientRects().length);
    buttons.sort((a, b) => a.getBoundingClientRect().left - b.getBoundingClientRect().left);
    const names = buttons.map((each) => (each.ariaLabel ?? each.textContent)!.replace(/[:,].*/, ''));
    return { isPushed: line.scrollWidth > line.clientWidth, first: names[0], last: names.at(-1), names };
  });
async function resize(page: Page, width: number): Promise<void> {
  await page.evaluate((width) => (window.chart.box.style.width = `${width}px`), width);
  for (let i = 0; i < 4; i++) {
    await nextFrame(page);
  }
}

test.describe('on a phone', () => {
  test.use({ viewport: { width: 390, height: 700 }, hasTouch: true });

  test('what does not fit is in the list, the last one of the page first. The interval and "Buy" stay', async ({
    page,
  }) => {
    await mount(page);
    const before = await dock(page);
    expect(before).toMatchObject({ isPushed: false, first: 'Interval', last: 'More' });
    expect(before.names).toContain('Buy');
    expect(before.names).not.toContain('Help');
    await more(page).tap();
    await expect(items(page).last()).toHaveAccessibleName('Help');
    // The line on the chart says the same.
    await expect(item(page, /^Market info/)).toContainText('Trading halted · Volatility');
    const list = (await page.getByRole('menu').boundingBox())!;
    expect([list.x >= 0, list.x + list.width <= 390, list.y >= 0]).toEqual([true, true, true]);
    await item(page, 'Help').tap();
    await expect(page.getByRole('menu')).toHaveCount(0);
    expect(await page.evaluate(() => (window as unknown as { pressed: string[] }).pressed)).toEqual(['Help']);
    expect(await errors(page)).toEqual([]);
  });

  test('the facts about the market open below the chart', async ({ page }) => {
    await mount(page);
    await more(page).tap();
    await item(page, /^Market info/).tap();
    await expect(page.getByRole('menu')).toHaveCount(0);
    const [chart, panel] = [
      await page.locator('[aria-roledescription=chart]').boundingBox(),
      await page.locator('[data-part=side]').boundingBox(),
    ];
    expect(chart!.height).toBeGreaterThan(200);
    expect(panel!.y).toBeGreaterThanOrEqual(chart!.y + chart!.height);
  });

  test('a list of choices opens in the same place, with a way back, and so does the calendar', async ({ page }) => {
    await mount(page);
    await more(page).tap();
    await item(page, /^Price scale/).tap();
    await expect(page.getByRole('menu', { name: 'Price scale' })).toBeVisible();
    await item(page, 'Back').tap();
    await expect(page.getByRole('menu', { name: 'More' })).toBeVisible();
    await item(page, /^Price scale/).tap();
    await page.getByRole('menuitemradio', { name: 'Logarithmic' }).tap();
    await expect(page.getByRole('menu')).toHaveCount(0);
    await expect.poll(() => page.evaluate(() => window.chart.chart.state.scale)).toBe('logarithmic');
    await more(page).tap();
    await expect(item(page, /^Price scale/)).toContainText('Log');
    await item(page, 'Go to a date').tap();
    const dialog = page.getByRole('dialog', { name: 'Go to a date' });
    await expect(dialog).toBeVisible();
    const { x, width, y } = (await dialog.boundingBox())!;
    expect([x >= 0, x + width <= 390, y >= 0]).toEqual([true, true, true]);
    await page.keyboard.press('Escape');
    await expect(dialog).toHaveCount(0);
    await expect(more(page)).toBeFocused();
  });

  test('a button that is disabled while the list is open cannot be pressed in it', async ({ page }) => {
    await mount(page);
    const disable = (disabled: boolean) =>
      page.evaluate((disabled) => (window.chart.chart.modules as any).help.update({ disabled }), disabled);
    await more(page).tap();
    await disable(true);
    await expect(item(page, 'Help')).toBeDisabled();
    await item(page, 'Help').tap({ force: true });
    const pressed = () => page.evaluate(() => (window as unknown as { pressed: string[] }).pressed);
    expect(await pressed()).toEqual([]);
    await disable(false);
    await item(page, 'Help').tap();
    expect(await pressed()).toEqual(['Help']);
    expect(await errors(page)).toEqual([]);
  });

  test('a second press on "More" closes what stands in its place', async ({ page }) => {
    await mount(page);
    for (const [name, role] of [
      [/^Price scale/, 'menu'],
      ['Go to a date', 'dialog'],
    ] as const) {
      await more(page).tap();
      await item(page, name).tap();
      await expect(page.getByRole(role, { name })).toBeVisible();
      await more(page).tap();
      await expect(page.getByRole('menu').or(page.getByRole('dialog'))).toHaveCount(0);
      await expect(more(page)).toBeFocused();
    }
  });

  test('in Polish', async ({ page }) => {
    await mount(page, { polish: true });
    expect(await dock(page)).toMatchObject({ isPushed: false, last: 'Więcej' });
    await more(page).tap();
    await expect(item(page, /^Skala cen/)).toBeVisible();
    await item(page, /^Skala cen/).tap();
    await expect(item(page, 'Wróć')).toBeVisible();
  });
});

test('a wide chart has none, and with another width the buttons go and come back, with the focus', async ({ page }) => {
  await mount(page, { width: 800 });
  await expect(more(page)).toHaveCount(0);
  await page.getByRole('button', { name: 'Help' }).focus();
  await resize(page, 374);
  await expect(more(page)).toBeFocused();
  await page.keyboard.press('Enter');
  await expect(items(page).first()).toBeFocused();
  await page.keyboard.press('Escape');
  await expect(more(page)).toBeFocused();
  await resize(page, 800);
  await expect(more(page)).toHaveCount(0);
  await expect(page.getByRole('button', { name: 'Help' })).toBeVisible();
  // Without the module everything stands where it stood.
  await resize(page, 374);
  await page.evaluate(() => {
    const { harness, chart } = window;
    chart.chart.update({ modules: [harness.customButton({ name: 'help', label: 'Help', onPress() {} }) as AnyModule] });
  });
  await expect(page.getByRole('button', { name: 'Help' })).toBeVisible();
  expect(await errors(page)).toEqual([]);
});

test('what an item has opened closes when its button comes back, and the keys go to the chart', async ({ page }) => {
  await mount(page);
  for (const [name, role] of [
    [/^Price scale/, 'menu'],
    ['Go to a date', 'dialog'],
  ] as const) {
    await more(page).click();
    await item(page, name).click();
    await expect(page.getByRole(role, { name })).toBeVisible();
    await resize(page, 800);
    await expect(page.getByRole('button', { name })).toHaveAttribute('aria-expanded', 'false');
    await expect(page.locator('[aria-roledescription=chart]')).toBeFocused();
    await resize(page, 320);
    await expect(more(page)).toBeVisible();
    await expect(page.getByRole('menu').or(page.getByRole('dialog'))).toHaveCount(0);
  }
  expect(await errors(page)).toEqual([]);
});

test('a list that is open while its button goes into "More" can still open what an item has', async ({ page }) => {
  await mount(page, { width: 800, layouts: true });
  await page.getByRole('button', { name: 'Layouts' }).click();
  await resize(page, 374);
  await expect(page.getByRole('button', { name: 'Layouts' })).toHaveCount(0);
  await item(page, 'New layout from this one').click();
  const form = (await page.getByRole('dialog').boundingBox())!;
  const { x, width } = (await page.locator('[aria-roledescription=chart]').boundingBox())!;
  expect([form.x >= x, form.x + form.width <= x + width]).toEqual([true, true]);
  expect(await errors(page)).toEqual([]);
});
