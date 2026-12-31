// Our menu at a right click, a resting finger and the menu key: what it has, where it stands, and what closes it.
import { expect, test, type Page } from '@playwright/test';
import type { ContextMenuOptions } from '../../src/context-menu.ts';
import type { ModuleChart } from '../../src/module-types.ts';
import { expectCandles, nextFrame, open } from './chart-setup.ts';
import { giveFinger } from './finger-setup.ts';
import { chartHasFocus } from './hit-list-setup.ts';
import { watchMenus } from './hits-setup.ts';
import { at, layout } from './input-setup.ts';
import { errors } from './modules-setup.ts';
import { tap, toucher } from './touch.ts';

declare global {
  interface Window {
    pressed: string[];
    changedMenus: unknown[];
  }
}

interface Setup {
  width?: number;
  height?: number;
  polish?: boolean;
  without?: boolean; // the menu
  change?: 'own' | 'nothing';
}

/** A chart with an EMA, a trend line in the middle, the kinds of scale, and with the menu. */
async function mountMenu(page: Page, setup: Setup = {}): Promise<void> {
  await open(page);
  await page.evaluate(({ width = 900, height = 500, polish, without, change }) => {
    const { contextMenu, customMenuItem, drawings, ema, indicators, language, mount, pl, scales, trendLine } =
      window.harness;
    Object.assign(window, { pressed: [], changedMenus: [] });
    const changes: Record<string, ContextMenuOptions['change']> = {
      own: ({ groups }) =>
        groups.map((group) => ({ ...group, items: group.items.filter(({ key }) => key !== 'copy-price') })),
      nothing: ({ title, groups }) => {
        window.changedMenus.push([title ?? null, groups.flatMap(({ items }) => items.map(({ key }) => key))]);
        return [];
      },
    };
    window.chart = mount({
      width,
      height,
      chart: {
        modules: [
          ...(polish ? [language(pl)] : []),
          ...(without ? [] : [contextMenu(change && { change: changes[change] })]),
          customMenuItem({
            name: 'alert',
            label: 'Add alert',
            onPress: ({ state }, { price }) => void window.pressed.push(`${state.symbol} ${price}`),
          }),
          indicators({ available: [ema], initial: [{ id: 'ema' }] }),
          drawings({ available: [trendLine] }),
          scales.priceScale(),
        ],
      },
    });
  }, setup);
  await expectCandles(page);
}

const menu = (page: Page) => page.locator('[data-part=context-menu]').getByRole('menu');
const items = (page: Page) => menu(page).locator('[role^=menuitem]');
const item = (page: Page, name: string | RegExp) => menu(page).locator('[role^=menuitem]').filter({ hasText: name });
const rightClick = async (page: Page, x: number, y: number) =>
  page.mouse.click(...(await at(page, x, y)), { button: 'right' });
const row = (page: Page) => page.locator('[data-part=legend-row]').filter({ hasText: 'EMA' });
async function rightClickRow(page: Page): Promise<void> {
  const { x, y } = (await row(page).boundingBox())!;
  await page.mouse.click(x + 6, y + 8, { button: 'right' });
}

test('a right click on the free plot: the menu stands at the pointer, and the browser shows none', async ({ page }) => {
  await mountMenu(page);
  const menus = await watchMenus(page);
  await rightClick(page, 200, 380);
  await expect(items(page)).toHaveText([/^Copy price \d/, 'Add alert', 'Back to the newest bar', 'Auto scale']);
  await expect(items(page).first()).toBeFocused();
  expect(await menus()).toEqual([true]);
  await item(page, 'Add alert').click();
  await expect(menu(page)).toHaveCount(0);
  expect([await page.evaluate(() => window.pressed), await errors(page)]).toEqual([
    [expect.stringMatching(/^AAPL \d+(\.\d{1,2})?$/)],
    [],
  ]);
});

test('a price that the page has written is copied as it is', async ({ page }) => {
  await mountMenu(page, { polish: true });
  await page.evaluate(() => {
    const writeText = async (text: string) => void window.pressed.push(text);
    Object.defineProperty(navigator, 'clipboard', { value: { writeText } });
    window.chart.chart.update({ priceAxis: { format: (price) => `1\u00a0000 ${price.toFixed(1)}` } });
  });
  await nextFrame(page);
  await rightClick(page, 200, 380);
  await item(page, /1\u00a0000/).click();
  expect(await page.evaluate(() => window.pressed)).toEqual([expect.stringMatching(/^1\u00a0000 \d+\.\d$/)]);
});

test('without the module the browser has its menu, also on a line and on a row', async ({ page }) => {
  await mountMenu(page, { without: true });
  const menus = await watchMenus(page);
  await rightClick(page, 200, 380);
  await rightClickRow(page);
  await expect(menu(page)).toHaveCount(0);
  expect(await menus()).toEqual([false, false]);
});

test('Escape, a press outside, another symbol and a second right click close it, and the focus goes back', async ({
  page,
}) => {
  await mountMenu(page);
  await page.mouse.click(...(await at(page, 200, 380)));
  await rightClick(page, 200, 380);
  await expect(menu(page)).toHaveCount(1);
  await page.keyboard.press('Escape');
  await expect(menu(page)).toHaveCount(0);
  expect(await chartHasFocus(page)).toBe(true);

  await rightClick(page, 200, 380);
  await page.mouse.click(...(await at(page, 600, 60)));
  await expect(menu(page)).toHaveCount(0);

  await rightClick(page, 200, 380);
  await rightClick(page, 600, 380);
  await expect(menu(page)).toHaveCount(1);
  const { x } = (await menu(page).boundingBox())!;
  expect(x).toBeGreaterThan(400);
  await page.evaluate(() => window.chart.chart.update({ symbol: 'MSFT' }));
  await expect(menu(page)).toHaveCount(0);
});

test('in every corner all of it is inside of the chart and of the window', async ({ page }) => {
  await page.setViewportSize({ width: 700, height: 420 });
  await mountMenu(page);
  for (const [x, y] of [
    [20, 60],
    [640, 60],
    [20, 320],
    [640, 320],
  ] as const) {
    await rightClick(page, x, y);
    const box = (await menu(page).boundingBox())!;
    const [left, top] = await at(page, 0, 0);
    expect(box.x).toBeGreaterThanOrEqual(left);
    expect(box.y).toBeGreaterThanOrEqual(top);
    expect(box.x + box.width).toBeLessThanOrEqual(700);
    expect(box.y + box.height).toBeLessThanOrEqual(420);
    await page.keyboard.press('Escape');
  }
});

test('an indicator is hidden from its row, shown again by its button, and removed', async ({ page }) => {
  await mountMenu(page);
  const hidden = () =>
    page.evaluate(() =>
      (
        window.chart.chart.modules as unknown as { indicators: { active: { hidden?: boolean }[] } }
      ).indicators.active.map((each) => Boolean(each.hidden)),
    );
  await rightClickRow(page);
  await expect(menu(page)).toHaveAccessibleName('EMA 20');
  await expect(items(page)).toHaveText(['Settings', 'Hide', 'Remove']);
  await item(page, 'Hide').click();
  await expect(row(page)).toContainText('hidden');
  expect(await hidden()).toEqual([true]);
  await row(page).getByRole('button', { name: 'Show EMA 20' }).focus();
  await page.keyboard.press('Enter');
  expect(await hidden()).toEqual([false]);
  await rightClickRow(page);
  await item(page, 'Settings').click();
  await expect(page.getByRole('dialog')).toBeVisible();
  await page.keyboard.press('Escape');
  await rightClickRow(page);
  await item(page, 'Remove').click();
  await expect(row(page)).toContainText('EMA 20 removed');
  expect(await hidden()).toEqual([]);
});

test('the line of an indicator has the menu of its row, and a press on it is still one on the chart', async ({
  page,
}) => {
  await mountMenu(page);
  // The candles can be there before the line is.
  const found = await page.waitForFunction(() => {
    const { drawn } = (
      window.chart.chart as unknown as { picture: { drawn: import('../../src/chart/pane-frame.ts').Drawn } }
    ).picture;
    const frame = drawn.frames[0]!;
    // Down a column until the line is there.
    for (let y = 0; y < 400; y++) {
      const at = { x: 400, y, reach: 1, index: frame.index(400) } as never;
      if (drawn.layers[0]!.some((layer) => [layer.hit?.(at, frame) ?? []].flat().length)) {
        return [400, y];
      }
    }
    return null;
  });
  const [x, y] = (await found.jsonValue())!;
  await rightClick(page, x!, y!);
  await expect(menu(page)).toHaveAccessibleName('EMA 20');
  await page.keyboard.press('Escape');
  await page.mouse.click(...(await at(page, x!, y!)));
  await expect(menu(page)).toHaveCount(0);
});

test('the axis has the kinds of scale', async ({ page }) => {
  await mountMenu(page);
  await rightClick(page, (await layout(page)).width + 20, 200);
  await expect(items(page)).toHaveText([
    /^Copy price/,
    'Auto scale',
    'Linear',
    'Logarithmic',
    'Price',
    'Percent',
    'Index 100',
  ]);
  await expect(item(page, 'Linear')).toHaveAttribute('aria-checked', 'true');
  await item(page, 'Logarithmic').click();
  await expect.poll(() => page.evaluate(() => window.chart.chart.state.scale)).toBe('logarithmic');
});

test.describe('with the keyboard', () => {
  /** A trend line, selected or not. */
  const draw = (page: Page, isSelected: boolean) =>
    page.evaluate((isSelected) => {
      const { drawings } = window.chart.chart.modules as unknown as {
        drawings: import('../../src/drawings.ts').DrawingsApi;
      };
      const { bars } = (
        window.chart.chart as unknown as { picture: { drawn: import('../../src/chart/pane-frame.ts').Drawn } }
      ).picture.drawn.frames[0]!;
      const [from, to] = [bars.at(-40), bars.at(-20)];
      const line = drawings.add({
        tool: 'trend-line',
        points: [
          { time: from!.time, price: from!.close },
          { time: to!.time, price: to!.close },
        ],
      } as never);
      drawings.select(isSelected ? line : null);
    }, isSelected);

  for (const key of ['Shift+F10', 'ContextMenu']) {
    test(`${key} opens that of the selected drawing, or else that of the plot`, async ({ page }) => {
      await mountMenu(page);
      await page.locator('[aria-roledescription]').focus();
      await page.keyboard.press(key);
      await expect(items(page).first()).toHaveText(/^Copy price/);
      await page.keyboard.press('Escape');
      expect(await chartHasFocus(page)).toBe(true);
      await draw(page, true);
      await nextFrame(page);
      await page.keyboard.press(key);
      await expect(menu(page)).toHaveAccessibleName(/^Trend line, /);
      await expect(items(page)).toHaveText([
        'Settings',
        'Copy',
        'Lock',
        'Hide',
        'Bring to front',
        'Send to back',
        'Delete',
      ]);
      await page.keyboard.press('End');
      await page.keyboard.press('Enter');
      await expect(menu(page)).toHaveCount(0);
      const left = await page.evaluate(
        () =>
          (window.chart.chart.modules as unknown as { drawings: import('../../src/drawings.ts').DrawingsApi }).drawings
            .now.drawings.length,
      );
      expect([left, await chartHasFocus(page)]).toEqual([0, true]);
    });
  }

  test('on a button of a row it is that of the row, and closing gives the focus back to the button', async ({
    page,
  }) => {
    await mountMenu(page);
    const settings = row(page).getByRole('button', { name: 'Settings of EMA 20' });
    await settings.focus();
    await page.keyboard.press('Shift+F10');
    await expect(menu(page)).toHaveAccessibleName('EMA 20');
    await page.keyboard.press('Escape');
    await expect(settings).toBeFocused();
  });
});

test.describe('with a finger', () => {
  test.use({ hasTouch: true, viewport: { width: 390, height: 700 } });

  test('one that rests opens it, a tap does not, and every item is 44 px high', async ({ page, browserName }) => {
    await giveFinger(page, browserName);
    await mountMenu(page, { width: 390, height: 500, polish: true });
    const touch = await toucher(page, browserName);
    await tap(touch, 150, 400);
    await expect(menu(page)).toHaveCount(0);
    await touch('start', [0, 150, 400]);
    await page.waitForTimeout(600);
    await touch('end', [0, 150, 400]);
    await expect(items(page)).toHaveText([/^Kopiuj cenę/, 'Add alert', /najnowsz/, /skala/i]);
    for (const { height } of await items(page).evaluateAll((all) => all.map((each) => each.getBoundingClientRect()))) {
      expect(height).toBeGreaterThanOrEqual(44);
    }
    const box = (await menu(page).boundingBox())!;
    expect([box.x >= 0, box.x + box.width <= 390]).toEqual([true, true]);
    // A finger that moves drags the chart.
    await page.keyboard.press('Escape');
    await touch('start', [0, 150, 400]);
    await touch('move', [0, 220, 400]);
    await page.waitForTimeout(600);
    await touch('end', [0, 220, 400]);
    await expect(menu(page)).toHaveCount(0);
  });
});

test('a page leaves an item out, or takes the whole menu over', async ({ page }) => {
  await mountMenu(page, { change: 'own' });
  await rightClick(page, 200, 380);
  await expect(items(page)).toHaveText(['Add alert', 'Back to the newest bar', 'Auto scale']);
  await mountMenu(page, { change: 'nothing' });
  const menus = await watchMenus(page);
  await rightClickRow(page);
  await rightClick(page, 200, 380);
  await expect(menu(page)).toHaveCount(0);
  expect(await menus()).toEqual([true, true]);
  expect(await page.evaluate(() => window.changedMenus)).toEqual([
    ['EMA 20', ['settings', 'hide', 'remove']],
    [null, ['copy-price', 'alert', 'latest', 'auto-scale']],
  ]);
});

test('two modules add the same items: when one leaves, those of the other one stay', async ({ page }) => {
  await open(page);
  await page.evaluate(() => {
    const { harness } = window;
    const part = { items: () => ({ items: [{ key: 'ours', label: 'Ours', run() {} }] }) };
    const [first, second] = ['first', 'second'].map((name) => ({
      name,
      attach: ({ addMenu }: ModuleChart) => void addMenu(part),
    }));
    const menus = harness.contextMenu();
    window.chart = harness.mount({ chart: { modules: [first!, second!, menus] } });
    window.chart.chart.update({ modules: [first!, menus] });
  });
  await expectCandles(page);
  await rightClick(page, 200, 380);
  await expect(item(page, 'Ours')).toHaveCount(1);
  expect(await errors(page)).toEqual([]);
});

test('a module that adds the same items again with each change has them once', async ({ page }) => {
  await open(page);
  await page.evaluate(() => {
    const { harness } = window;
    const part = { items: () => ({ items: [{ key: 'ours', label: 'Ours', run() {} }] }) };
    const ours = {
      name: 'ours',
      attach({ addMenu, watch }: ModuleChart) {
        addMenu(part);
        watch(() => void addMenu(part));
      },
    };
    window.chart = harness.mount({ chart: { modules: [ours, harness.contextMenu()] } });
  });
  await expectCandles(page);
  await rightClick(page, 200, 380);
  await expect(item(page, 'Ours')).toHaveCount(1);
  expect(await errors(page)).toEqual([]);
});

test('items stand in the order of the modules in the list, also after another list', async ({ page }) => {
  await open(page);
  await page.evaluate(() => {
    const { contextMenu, customMenuItem, mount } = window.harness;
    const [menus, one, two, three] = [
      contextMenu(),
      ...['One', 'Two', 'Three'].map((label) => customMenuItem({ name: label.toLowerCase(), label, onPress() {} })),
    ];
    window.chart = mount({ chart: { modules: [menus!, one!, two!] } });
    window.chart.chart.update({ modules: [two!, three!, menus!, one!] });
  });
  await expectCandles(page);
  await rightClick(page, 200, 380);
  await expect(item(page, /^(One|Two|Three)$/)).toHaveText(['Two', 'Three', 'One']);
});
