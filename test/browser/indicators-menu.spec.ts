import { expect, test } from '@playwright/test';
import type { IndicatorsApi } from '../../src/indicators.ts';
import { more, nextFrame, open, openList, overRow, pressAt } from './chart-setup.ts';
import {
  button,
  chartRoot,
  field,
  form,
  isInside,
  item,
  menuButton,
  mountIndicators,
  names,
  openForm,
  saved,
  setLook,
} from './indicators-setup.ts';
import { shown } from './input-setup.ts';
import { errors, picture } from './modules-setup.ts';

test('with the mouse: add, change, remove, and add the same one twice', async ({ page }) => {
  await mountIndicators(page);
  for (const name of ['SMA', 'RSI', 'SMA']) {
    await menuButton(page).click();
    await item(page, name).click();
    await expect(page.getByRole('menu')).toHaveCount(0);
  }
  expect(await names(page)).toEqual(['SMA 20', 'SMA 20', 'RSI 14']);
  await overRow(page, 'SMA 20', 'last');
  await pressAt(page, 10_000);
  await button(page, 'Settings of SMA 20').last().click();
  await field(page, 'Length').fill('50');
  await button(page, 'Close').click();
  expect(await names(page)).toEqual(['SMA 20', 'SMA 50', 'RSI 14']);
  await overRow(page, 'SMA 20');
  await pressAt(page, 30_000);
  await button(page, 'Remove SMA 20').click();
  expect(await names(page)).toEqual(['SMA 50', 'SMA 20 removed', 'RSI 14']);
  expect(await saved(page)).toEqual([
    'sma 20',
    'sma 20,rsi 14',
    'sma 20,rsi 14,sma 20',
    'sma 20,rsi 14,sma 50',
    'rsi 14,sma 50',
  ]);
  expect(await errors(page)).toEqual([]);
});

test.describe('touch', () => {
  test.use({ hasTouch: true });

  test('with a finger: add, change, remove, and add the same one twice', async ({ page }) => {
    await mountIndicators(page, [], { width: 390 });
    for (let i = 0; i < 2; i++) {
      await menuButton(page).tap();
      await item(page, 'EMA').tap();
    }
    expect(await names(page)).toEqual(['EMA 20', 'EMA 20']);
    await more(page).tap();
    await pressAt(page, 10_000);
    await button(page, 'Settings of EMA 20').first().tap();
    // A field would open the keyboard over the chart.
    await expect(form(page)).toBeFocused();
    // A smaller font makes an iPhone zoom in when the field gets the focus.
    await expect(field(page, 'Length')).toHaveCSS('font-size', '16px');
    await field(page, 'Length').tap();
    await field(page, 'Length').fill('7');
    await button(page, 'Close').tap();
    expect(await names(page)).toEqual(['EMA 7', 'EMA 20']);
    await pressAt(page, 20_000);
    await more(page).tap();
    await pressAt(page, 30_000);
    await button(page, 'Remove EMA 20').tap();
    expect(await names(page)).toEqual(['EMA 7', 'EMA 20 removed']);
    // A press outside closes the menu.
    await menuButton(page).tap();
    await expect(page.getByRole('menu')).toBeVisible();
    await page.touchscreen.tap(300, 400);
    await expect(page.getByRole('menu')).toHaveCount(0);
    expect(await saved(page)).toEqual(['ema 20', 'ema 20,ema 20', 'ema 7,ema 20', 'ema 7']);
  });

  test('a double tap on Remove takes one indicator, not also the one that moves under the finger', async ({ page }) => {
    await mountIndicators(page, [{ id: 'sma' }, { id: 'ema' }, { id: 'sma', inputs: { length: 30 } }], { width: 390 });
    await openList(page);
    const { x, y } = (await button(page, 'Remove SMA 20').boundingBox())!;
    const tap = () => page.touchscreen.tap(x + 12, y + 12);
    await pressAt(page, 10_000);
    await tap();
    expect(await names(page)).toEqual(['EMA 20', 'SMA 30', 'SMA 20 removed']);
    await tap();
    expect(await names(page)).toEqual(['EMA 20', 'SMA 30', 'SMA 20 removed']);
    await pressAt(page, 10_400);
    await tap();
    expect(await names(page)).toEqual(['SMA 30', 'EMA 20 removed']);
  });
});

test('with the keyboard alone: add, change, remove, and add the same one twice', async ({ page, browserName }) => {
  // By default Safari goes to buttons only with the Option key, on every page.
  const tab = browserName === 'webkit' ? 'Alt+Tab' : 'Tab';
  const press = async (...keys: string[]) => {
    for (const key of keys) {
      await page.keyboard.press(key);
    }
  };
  await mountIndicators(page);
  await press(tab);
  await expect(menuButton(page)).toBeFocused();
  await press('Enter');
  await expect(item(page, 'SMA')).toBeFocused();
  // Around both ends.
  await press('ArrowUp');
  await expect(item(page, 'MACD')).toBeFocused();
  await press('ArrowDown', 'ArrowDown');
  await expect(item(page, 'EMA')).toBeFocused();
  await press('End');
  await expect(item(page, 'MACD')).toBeFocused();
  await press('Home', 'Enter');
  await expect(menuButton(page)).toBeFocused();
  await press('Space', 'Space');
  expect(await names(page)).toEqual(['SMA 20', 'SMA 20']);

  // The chart, and the first button in the rows.
  await press(tab, tab);
  await expect(button(page, 'Settings of SMA 20').first()).toBeFocused();
  await press('Enter');
  await expect(field(page, 'Length')).toBeFocused();
  await page.keyboard.type('50');
  await press('Escape');
  await expect(button(page, 'Settings of SMA 50')).toBeFocused();
  await expect.poll(() => names(page)).toEqual(['SMA 50', 'SMA 20']);
  await press(tab, tab, tab);
  await expect(button(page, 'Remove SMA 20')).toBeFocused();
  await press('Enter');
  expect(await names(page)).toEqual(['SMA 50', 'SMA 20 removed']);
  await expect(chartRoot(page)).toBeFocused();
  // 5 on the way to 50.
  expect(await saved(page)).toEqual(['sma 20', 'sma 20,sma 20', 'sma 5,sma 20', 'sma 50,sma 20', 'sma 50']);
});

test('a screen reader hears what was added, also when it is the same one again', async ({ page }) => {
  await mountIndicators(page);
  await page.evaluate(() => {
    const heard: string[] = [];
    Object.assign(window, { heard });
    // It has to be there before its text.
    const region = document.querySelector('[data-part=top-row] [aria-live=polite]')!;
    new MutationObserver(() => region.textContent && heard.push(region.textContent)).observe(region, {
      childList: true,
      characterData: true,
      subtree: true,
    });
  });
  const heard = () => page.evaluate(() => (window as unknown as { heard: string[] }).heard);
  for (const name of ['SMA', 'SMA', 'MACD']) {
    await menuButton(page).focus();
    await page.keyboard.press('Enter');
    await item(page, name).focus();
    await page.keyboard.press('Enter');
    await nextFrame(page);
  }
  expect(await heard()).toEqual(['SMA 20 added', 'SMA 20 added', 'MACD 12 26 9 added']);
  await setLook(page, { polish: true });
  await menuButton(page).click();
  await item(page, 'RSI').click();
  await nextFrame(page);
  expect((await heard()).at(-1)).toBe('Dodano RSI 14');
  // It is only for them.
  expect(
    await page.locator('[data-part=top-row] [aria-live=polite]').evaluate((each) => each.getBoundingClientRect().width),
  ).toBeLessThan(2);
});

test('Escape, Tab, the button, a press outside and picking close the list. The focus goes back to the button', async ({
  page,
  browserName,
}) => {
  await mountIndicators(page);
  // The page has a dialog of its own around the chart, for example.
  await page.evaluate(() => {
    const seen = Object.assign(window, { escapes: 0, last: undefined as KeyboardEvent | undefined });
    addEventListener('keydown', (event) => (seen.last = event), true);
    addEventListener('keydown', ({ key }) => (seen.escapes += Number(key === 'Escape')));
  });
  // A native dialog does not hear of the key, but closes unless it is prevented.
  const isPrevented = () => page.evaluate(() => (window as unknown as { last: KeyboardEvent }).last.defaultPrevented);
  const menu = page.getByRole('menu');
  const isOpen = async () => {
    expect(await menuButton(page).getAttribute('aria-expanded')).toBe('true');
    await expect(menu).toBeVisible();
  };
  await menuButton(page).click();
  await isOpen();
  const list = (await menu.boundingBox())!;
  const opener = (await menuButton(page).boundingBox())!;
  expect(list.y).toBeGreaterThanOrEqual(opener.y + opener.height);
  const chart = (await page.locator('[role=group][aria-roledescription]').first().boundingBox())!;
  expect(list.x).toBeCloseTo(Math.min(opener.x, chart.x + chart.width - 8 - list.width), 0);
  // The space between its items is a part of it.
  await page.mouse.click(list.x + 20, list.y + 2);
  await isOpen();
  // No item is marked now, so up goes to the last one.
  await page.keyboard.press('ArrowUp');
  await expect(item(page, 'MACD')).toBeFocused();
  await page.keyboard.press('Escape');
  await expect(menu).toHaveCount(0);
  await expect(menuButton(page)).toBeFocused();
  expect(await menuButton(page).getAttribute('aria-expanded')).toBe('false');
  expect(await isPrevented()).toBe(true);
  expect(await page.evaluate(() => (window as unknown as { escapes: number }).escapes)).toBe(0);
  // Nothing is open any more, so the next one is for the page.
  await page.keyboard.press('Escape');
  expect(await isPrevented()).toBe(false);
  expect(await page.evaluate(() => (window as unknown as { escapes: number }).escapes)).toBe(1);

  await menuButton(page).click();
  await menuButton(page).click();
  await expect(menu).toHaveCount(0);
  await expect(menuButton(page)).toBeFocused();

  await menuButton(page).click();
  await page.keyboard.press(browserName === 'webkit' ? 'Alt+Tab' : 'Tab');
  await expect(menu).toHaveCount(0);
  await expect(chartRoot(page)).toBeFocused();

  await menuButton(page).click();
  await page.mouse.click(200, 300);
  await expect(menu).toHaveCount(0);
  await expect(chartRoot(page)).toBeFocused();
  expect(await saved(page)).toEqual([]);
});

test('a held Enter picks once', async ({ page }) => {
  await mountIndicators(page);
  await menuButton(page).focus();
  for (let i = 0; i < 5; i++) {
    await page.keyboard.down('Enter');
  }
  await page.keyboard.up('Enter');
  await expect(item(page, 'SMA')).toBeFocused();
  for (let i = 0; i < 5; i++) {
    await page.keyboard.down('Enter');
  }
  await page.keyboard.up('Enter');
  expect(await saved(page)).toEqual(['sma 20']);
  await expect(page.getByRole('menu')).toHaveCount(0);
});

test('keys and the wheel in the list never move the chart, and the pointer marks the item under it', async ({
  page,
}) => {
  await mountIndicators(page);
  const before = await shown(page);
  await menuButton(page).click();
  // Nor the page, which is higher than the window here.
  await page.evaluate(() => (document.body.style.height = '3000px'));
  for (const key of ['ArrowDown', 'ArrowLeft', 'ArrowRight', '+', '-', '=', 'End']) {
    await page.keyboard.press(key);
  }
  await nextFrame(page);
  expect(await page.evaluate(() => scrollY)).toBe(0);
  const { x, y } = (await item(page, 'RSI').boundingBox())!;
  await page.mouse.move(x + 5, y + 5);
  await expect(item(page, 'RSI')).toBeFocused();
  const wheeled = await page.evaluateHandle(() => ({
    done: new Promise<void>((done) => addEventListener('wheel', () => done(), { capture: true, once: true })),
  }));
  await page.mouse.wheel(0, 100);
  // On a busy machine it came only after the list was closed, and then the chart has it.
  await wheeled.evaluate(({ done }) => done);
  // A page that scrolls would bring the chart under the mouse, and WebKit gives it the same wheel.
  await page.waitForTimeout(100);
  expect(await page.evaluate(() => scrollY)).toBe(0);
  await page.keyboard.press('Escape');
  expect(await shown(page)).toEqual(before);
});

test('another theme and another language while the list is open: it takes both and keeps its place', async ({
  page,
}) => {
  await mountIndicators(page);
  await menuButton(page).click();
  await page.keyboard.press('ArrowDown');
  await expect(page.getByRole('menu', { name: 'Indicators' })).toHaveCSS('background-color', 'rgba(27, 28, 31, 0.42)');
  await setLook(page, { polish: true, light: true });
  await expect(page.getByRole('menu', { name: 'Wskaźniki' })).toHaveCSS(
    'background-color',
    'rgba(255, 255, 255, 0.48)',
  );
  await expect(page.getByRole('menu')).toHaveCSS('color', 'rgb(26, 27, 34)');
  await expect(button(page, 'Wskaźniki')).toBeVisible();
  await expect(item(page, 'EMA')).toBeFocused();
});

test('onChange: the list as JSON, given back as initial, gives the same picture and calls nobody', async ({ page }) => {
  await mountIndicators(page, [], { bars: 300 });
  await page.evaluate(() => {
    const { api } = window;
    api.change(api.add({ id: 'sma' }), { inputs: { length: 7, color: '#ff00ff', width: 2.5 } });
    api.add({ id: 'macd', inputs: { fast: 5 } });
    api.add({ id: 'sma', inputs: { length: 50 } });
  });
  await nextFrame(page);
  const [before, rows] = [await picture(page), await names(page)];
  const last = await page.evaluate(() => JSON.parse(window.saved.at(-1)!));
  await mountIndicators(page, last, { bars: 300 });
  expect(await names(page)).toEqual(rows);
  expect(rows).toEqual(['SMA 7', 'SMA 50', 'MACD 5 26 9']);
  expect(await picture(page)).toBe(before);
  expect(await saved(page)).toEqual([]);
});

test('controls: false has no button and no row above the chart, and nothing in the legend to press. The API goes on', async ({
  page,
}) => {
  await mountIndicators(page, [{ id: 'sma' }], { options: { controls: false } });
  await expect(page.locator('[data-part=top-row]')).toHaveCount(0);
  await expect(page.getByRole('button')).toHaveCount(0);
  await page.evaluate(() => window.api.add({ id: 'rsi' }));
  expect(await names(page)).toEqual(['SMA 20', 'RSI 14']);
  await expect(page.getByRole('button')).toHaveCount(0);
});

test('update({ controls }) while the list and the form are open, and back', async ({ page }) => {
  await mountIndicators(page, [{ id: 'sma' }]);
  await openForm(page, 'SMA 20');
  await menuButton(page).click();
  await page.evaluate(() => window.api.update({ controls: false }));
  await nextFrame(page);
  await expect(page.getByRole('button')).toHaveCount(0);
  await expect(page.getByRole('menu')).toHaveCount(0);
  await expect(form(page)).toHaveCount(0);
  expect(await names(page)).toEqual(['SMA 20']);
  await page.evaluate(() => window.api.update({ controls: true }));
  await nextFrame(page);
  await menuButton(page).click();
  await item(page, 'RSI').click();
  expect(await names(page)).toEqual(['SMA 20', 'RSI 14']);
  await expect(button(page, 'Remove RSI 14')).toHaveCount(1);
});

test('update({ available }) while the list is open', async ({ page }) => {
  await mountIndicators(page, [{ id: 'sma' }]);
  await menuButton(page).click();
  await page.keyboard.press('ArrowDown');
  await page.evaluate(() => {
    const { sma, ema, rsi, macd } = window.harness;
    // The same ones again, as an app may do in every render.
    window.api.update({ available: [sma, ema, rsi, macd] });
  });
  await expect(item(page, 'EMA')).toBeFocused();
  await page.evaluate(() => window.api.update({ available: [window.harness.rsi] }));
  await expect(page.getByRole('menuitem')).toHaveText([/^RSI/]);
  await expect(item(page, 'RSI')).toBeFocused();
  await page.keyboard.press('Enter');
  // What the list has no more stays on the chart, with its buttons.
  expect(await names(page)).toEqual(['SMA 20', 'RSI 14']);
  await openList(page);
  await expect(button(page, 'Settings of SMA 20')).toHaveCount(1);
});

test('30 indicators at 320 x 240 px: the list stays inside and scrolls, also with the keys', async ({ page }) => {
  await page.setViewportSize({ width: 320, height: 240 });
  await open(page);
  await page.evaluate(() => {
    document.body.style.margin = '0';
    const { mount, indicators, defineIndicator, sma, study } = window.harness;
    const available = Array.from({ length: 30 }, (_, i) =>
      defineIndicator({ ...sma, id: `sma-${i}`, name: `Average number ${i} with a long name` }),
    );
    // The button stands far to the right.
    const element = document.createElement('div');
    Object.assign(element.style, { width: '190px', height: '28px' });
    window.chart = mount({
      width: 320,
      height: 240,
      chart: { modules: [study('search', { element }), indicators({ available })] },
    });
  });
  await menuButton(page).click();
  await nextFrame(page);
  expect(await isInside(page, 'menu')).toBe(true);
  // From the field into the list.
  await page.keyboard.press('ArrowDown');
  await page.keyboard.press('End');
  const last = item(page, 'Average number 29 with a long name');
  await expect(last).toBeFocused();
  await expect(last).toBeInViewport({ ratio: 0.9 });
  await page.keyboard.press('Enter');
  expect(
    await page.evaluate(
      () => (window.chart.chart.modules as unknown as { indicators: IndicatorsApi }).indicators.active[0]!.id,
    ),
  ).toBe('sma-29');
});

test('a chart in a closed shadow root: the mouse, the keys and the focus work as outside of one', async ({ page }) => {
  await mountIndicators(page, [{ id: 'rsi' }]);
  await page.evaluate(() => {
    const host = document.body.appendChild(document.createElement('div'));
    const root = host.attachShadow({ mode: 'closed' });
    root.append(window.chart.box);
    Object.assign(window, { root });
  });
  await nextFrame(page);
  const inRoot = (selector: string, name = '') =>
    page.evaluateHandle(
      ({ selector, name }) => {
        const { root } = window as unknown as { root: ShadowRoot };
        return [...root.querySelectorAll<HTMLElement>(selector)].find((each) =>
          (each.ariaLabel ?? each.textContent)!.includes(name),
        )!;
      },
      { selector, name },
    );
  const focused = () =>
    page.evaluate(() => {
      const { activeElement } = (window as unknown as { root: ShadowRoot }).root;
      return activeElement?.getAttribute('aria-label') ?? activeElement?.textContent;
    });
  const click = async (selector: string, name: string) => (await inRoot(selector, name)).asElement()!.click();
  await click('button', 'Indicators');
  expect(await focused()).toContain('SMA');
  await click('[role=menuitem]', 'MACD');
  expect(await focused()).toBe('Indicators');
  expect(await names(page)).toEqual(['RSI 14', 'MACD 12 26 9']);
  // A press outside.
  await click('button', 'Indicators');
  await page.mouse.click(400, 300);
  expect(
    await page.evaluate(() => (window as unknown as { root: ShadowRoot }).root.querySelector('[role=menu]')),
  ).toBeNull();

  await (await inRoot('button', 'Settings of RSI 14')).asElement()!.focus();
  await page.keyboard.press('Enter');
  await page.keyboard.type('7');
  await page.keyboard.press('Escape');
  await nextFrame(page);
  expect(await focused()).toBe('Settings of RSI 7');
});

test('two charts on one page, with one module object, do not share menus or settings', async ({ page }) => {
  await open(page);
  await page.evaluate(() => {
    const { mount, indicators, sma, rsi } = window.harness;
    const module = indicators({ available: [sma, rsi], initial: [{ id: 'sma' }] });
    window.charts = [0, 1].map(() => mount({ height: 300, chart: { modules: [module] } }));
  });
  await nextFrame(page);
  const [first, second] = [0, 1].map((i) => page.locator('body > div').nth(i));
  const rows = async () => {
    await nextFrame(page);
    return Promise.all(
      [first!, second!].map((chart) => chart.locator('[data-part=legend-row] > :first-child').allTextContents()),
    );
  };
  await first!.getByRole('button', { name: 'Indicators' }).click();
  await expect(second!.getByRole('menu')).toHaveCount(0);
  await second!.getByRole('button', { name: 'Indicators' }).click();
  await expect(first!.getByRole('menu')).toHaveCount(0);
  await second!.getByRole('menuitem', { name: 'RSI' }).click();
  expect(await rows()).toEqual([['SMA 20'], ['SMA 20', 'RSI 14']]);

  for (const [chart, length] of [
    [first!, '5'],
    [second!, '9'],
  ] as const) {
    await more(page)
      .nth(chart === first ? 0 : 1)
      .focus();
    await page.keyboard.press('Enter');
    await chart.getByRole('button', { name: 'Settings of SMA 20' }).focus();
    await page.keyboard.press('Enter');
    await chart.getByLabel('Length').fill(length);
  }
  expect(await rows()).toEqual([['SMA 5'], ['SMA 9', 'RSI 14']]);
  // Every field has its own reason, also where both forms have the same fields.
  await first!.getByLabel('Length').fill('x');
  await expect(first!.getByLabel('Length')).toHaveAccessibleDescription('Not a number');
  await expect(second!.getByLabel('Length')).toHaveAccessibleDescription('');
});

test('the chart or the module goes while the list and the form are open: nothing is left, and no error', async ({
  page,
}) => {
  const failures: string[] = [];
  page.on('pageerror', ({ message }) => failures.push(message));
  // What would keep a chart in memory: listeners of the page, and observers.
  await page.addInitScript(() => {
    const held = new Set<unknown>();
    const { addEventListener: add, removeEventListener: remove } = window;
    Object.assign(window, {
      held,
      addEventListener(type: string, listener: EventListener, options?: boolean) {
        if (type === 'pointerdown') {
          held.add(listener);
        }
        add(type, listener, options);
      },
      removeEventListener(type: string, listener: EventListener, options?: boolean) {
        held.delete(listener);
        remove(type, listener, options);
      },
    });
    window.ResizeObserver = class extends ResizeObserver {
      override observe(target: Element) {
        held.add(this);
        super.observe(target);
      }
      override disconnect() {
        held.delete(this);
        super.disconnect();
      }
    };
  });
  const held = () => page.evaluate(() => (window as unknown as { held: Set<unknown> }).held.size);
  for (const end of ['update', 'destroy'] as const) {
    await mountIndicators(page, [{ id: 'sma' }]);
    const before = await held();
    await openForm(page, 'SMA 20');
    await menuButton(page).click();
    // The list hears of a press outside of it. Nothing measures the chart for them.
    expect(await held()).toBe(before + 1);
    await page.evaluate((end) => {
      const { chart } = window.chart;
      if (end === 'update') {
        chart.update({ modules: [] });
      } else {
        chart.destroy();
      }
    }, end);
    await expect(page.locator('[data-part=top-row]')).toHaveCount(0);
    await expect(page.locator('[role=menu], [role=dialog]')).toHaveCount(0);
    await page.mouse.click(300, 300);
    await nextFrame(page);
    // Without elements nobody needs the width around the chart. That has an observer of its own, and Playwright a listener.
    expect(await held()).toBe(before - (end === 'update' ? 1 : 2));
    expect(await errors(page)).toEqual([]);
  }
  expect(failures).toEqual([]);
});
