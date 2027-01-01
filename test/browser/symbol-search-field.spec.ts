// The field of the symbol search: getting to it, pressing it again, leaving it, and what the page does around it.
import { devices, expect, test, type Page } from '@playwright/test';
import { nextFrame } from './chart-setup.ts';
import { errors } from './modules-setup.ts';
import {
  answer,
  ask,
  asked,
  field,
  find,
  list,
  matches,
  mountSearch,
  searching,
  symbol,
} from './symbol-search-setup.ts';

/** The middle of the lower half of the chart, where no list is. */
async function onChart(page: Page): Promise<[number, number]> {
  const box = (await page.locator('canvas[data-layer=overlay]').boundingBox())!;
  return [box.x + box.width / 2, box.y + box.height * 0.9];
}

async function expectLeft(page: Page, name: string): Promise<void> {
  await expect(list(page)).toBeHidden();
  await expect(field(page)).toHaveValue(name);
  await expect(field(page)).not.toBeFocused();
}

test('a field that kept the focus: the next press selects the name again, the one after it places the caret', async ({
  page,
}) => {
  await mountSearch(page);
  const press = async () => {
    await field(page).click();
    await nextFrame(page);
  };
  await press();
  await find(page, 'aa');
  await matches(page).first().click();
  // A look at the chart takes no focus.
  await page.mouse.move(...(await onChart(page)));
  await page.mouse.wheel(0, 50);
  await press();
  await ask(page, 'msft');
  await expect(field(page)).toHaveValue('msft');
  await page.keyboard.press('Escape');
  await page.keyboard.press('Escape');
  await expect(field(page)).toHaveValue('AAPL');
  await press();
  await page.keyboard.type('x');
  await expect(field(page)).toHaveValue('x');
  await page.evaluate(() => {
    (document.activeElement as HTMLElement).blur();
    window.searchApi.open();
  });
  await press();
  await page.keyboard.type('y');
  await expect(field(page)).toHaveValue('y');
  for (const key of ['Escape', 'Escape']) {
    await page.keyboard.press(key);
  }
  const selected = () => field(page).evaluate((input: HTMLInputElement) => input.selectionEnd! - input.selectionStart!);
  await press();
  expect(await selected()).toBe(4);
  await press();
  expect(await selected()).toBe(0);
});

test('the name that the field shows can be searched: pasted, typed and composed over itself', async ({ page }) => {
  await mountSearch(page, { chart: { symbol: 'NYSE:F' } });
  await field(page).focus();
  await page.keyboard.type('F');
  await expect.poll(() => asked(page)).toEqual(['F']);
  await answer(page, 0, [{ symbol: 'NYSE:F' }, { symbol: 'XETRA:F' }]);
  await expect(matches(page)).toHaveCount(2);
  for (const key of ['Escape', 'Escape']) {
    await page.keyboard.press(key);
  }
  // In one go, as a paste does it.
  await page.keyboard.insertText('F');
  await expect.poll(() => asked(page)).toEqual(['F-', 'F']);
  for (const key of ['Escape', 'Escape']) {
    await page.keyboard.press(key);
  }
  await field(page).evaluate((input) => {
    input.dispatchEvent(new CompositionEvent('compositionstart'));
    input.dispatchEvent(new InputEvent('input', { inputType: 'insertCompositionText', isComposing: true, data: 'F' }));
  });
  await expect.poll(() => asked(page)).toEqual(['F-', 'F-', 'F']);
});

test('the page changes the order of the modules: the text, the focus and the list stay', async ({
  page,
  browserName,
}) => {
  await mountSearch(page);
  const order = (searchFirst: boolean) =>
    page.evaluate((searchFirst) => {
      const holder = window as unknown as { menu?: ReturnType<Window['harness']['study']> };
      const menu = (holder.menu ??= window.harness.study('menu', { element: document.createElement('button') }));
      window.chart.chart.update({ modules: searchFirst ? [window.searchModule, menu] : [menu, window.searchModule] });
    }, searchFirst);
  await order(false);
  await field(page).focus();
  await find(page, 'aa');
  await page.keyboard.press('ArrowDown');
  await order(true);
  await nextFrame(page);
  await expect(field(page)).toBeFocused();
  await expect(field(page)).toHaveValue('aa');
  await page.keyboard.press('ArrowDown');
  await page.keyboard.press('Enter');
  expect(await symbol(page), browserName).toBe('XETRA:AAPL');
  // The pick has left the focus in the field, and the trader reads something further down.
  await page.evaluate(() => {
    document.body.style.paddingBottom = '4000px';
    window.scrollTo(0, 2000);
  });
  await order(false);
  await order(true);
  await nextFrame(page);
  await expect(field(page)).toBeFocused();
  expect(await page.evaluate(() => window.scrollY)).toBe(2000);
});

test('a button of the page may give the focus to a field that has it already', async ({ page }) => {
  await mountSearch(page);
  await page.evaluate(() => {
    const button = Object.assign(document.createElement('button'), { id: 'find', textContent: 'Find' });
    button.addEventListener('mousedown', (event) => {
      event.preventDefault();
      window.searchApi.open();
    });
    document.body.append(button);
  });
  await field(page).focus();
  await find(page, 'aa');
  await page.locator('#find').click({ delay: 50 });
  await nextFrame(page);
  await expect(field(page)).toBeFocused();
  await expect(field(page)).toHaveValue('aa');
});

test('the page moves the chart, and the field loses the focus without an event', async ({ page }) => {
  await mountSearch(page);
  const move = () =>
    page.evaluate(() => document.body.appendChild(document.createElement('section')).append(window.chart.box));
  await field(page).focus();
  await find(page, 'MSFT');
  await move();
  await page.evaluate(() => window.chart.chart.update({ symbol: 'NASDAQ:NVDA' }));
  await expectLeft(page, 'NVDA');
  await field(page).focus();
  await find(page, 'MSFT');
  await move();
  await page.mouse.click(...(await onChart(page)));
  await expectLeft(page, 'NVDA');
  expect((await asked(page)).every((each) => each.endsWith('-'))).toBe(true);
});

test('in a closed shadow root: a press on a match picks it, one on the chart closes the list', async ({ page }) => {
  await mountSearch(page);
  await page.evaluate(() => {
    const { box } = window.chart;
    const host = document.createElement('div');
    box.replaceWith(host);
    host.attachShadow({ mode: 'closed' }).append(box);
  });
  const press = async (selector: string) => {
    const [x, y] = await page.evaluate((selector) => {
      const { left, top, width, height } = window.chart.box.querySelector(selector)!.getBoundingClientRect();
      return [left + width / 2, top + height / 2] as const;
    }, selector);
    await page.mouse.click(x, y);
    await nextFrame(page);
  };
  const rows = () => page.evaluate(() => window.chart.box.querySelectorAll('[role=option]').length);
  await press('[role=combobox]');
  await page.keyboard.insertText('aa');
  await answer(page, await searching(page, 'aa'), [{ symbol: 'A' }, { symbol: 'B' }]);
  await press('[role=option]:last-child');
  expect(await symbol(page)).toBe('B');
  await page.keyboard.insertText('ab');
  await answer(page, await searching(page, 'ab'), [{ symbol: 'A' }]);
  await expect.poll(rows).toBe(1);
  await press('canvas[data-layer=overlay]');
  expect(await rows()).toBe(0);
});

test('the page scrolls to a field that gets the focus, in the middle, but not under a press or when the window comes back', async ({
  page,
}) => {
  await mountSearch(page);
  await page.evaluate(() => {
    document.body.style.margin = '3000px 0';
    document.body.prepend(Object.assign(document.createElement('button'), { id: 'before' }));
  });
  const fromTop = async (focus: () => Promise<unknown>) => {
    await page.evaluate(() => {
      document.querySelector<HTMLElement>('#before')!.focus();
      window.scrollTo(0, 0);
    });
    await focus();
    await expect(field(page)).toBeFocused();
    await nextFrame(page);
    return field(page).evaluate((input) => input.getBoundingClientRect().top / window.innerHeight);
  };
  for (const focus of [() => page.keyboard.press('Tab'), () => page.evaluate(() => window.searchApi.open())]) {
    const place = await fromTop(focus);
    expect(place).toBeGreaterThan(0.2);
    expect(place).toBeLessThan(0.8);
  }
  const back = await page.evaluate(() => {
    window.scrollTo(0, 0);
    const input = document.activeElement!;
    input.dispatchEvent(new FocusEvent('blur'));
    input.dispatchEvent(new FocusEvent('focus'));
    return window.scrollY;
  });
  expect(back).toBe(0);
  // The release would miss a field that moves away under the press.
  const pressed = await page.evaluate(() => {
    const input = document.activeElement as HTMLElement;
    input.blur();
    const { top, left, height } = input.getBoundingClientRect();
    window.scrollTo(0, top + height / 2);
    return { x: left + 20, y: height / 4, scrolled: window.scrollY };
  });
  await page.mouse.click(pressed.x, pressed.y);
  await nextFrame(page);
  await expect(field(page)).toBeFocused();
  // Safari itself moves it by some pixels.
  expect(Math.abs((await page.evaluate(() => window.scrollY)) - pressed.scrolled)).toBeLessThan(28);
});

test('a laptop that becomes a tablet: larger letters, and a pick takes the focus from the field', async ({ page }) => {
  await page.addInitScript(() => {
    const real = window.matchMedia.bind(window);
    const coarse = Object.assign(new EventTarget(), { matches: false });
    window.matchMedia = (query) =>
      query === '(pointer: coarse)' ? (coarse as unknown as MediaQueryList) : real(query);
    window.addEventListener('tablet', () => {
      coarse.matches = true;
      coarse.dispatchEvent(new Event('change'));
    });
  });
  await mountSearch(page);
  await field(page).focus();
  await find(page, 'aa');
  await expect(field(page)).toHaveCSS('font-size', '13px');
  await page.evaluate(() => void window.dispatchEvent(new Event('tablet')));
  await expect(field(page)).toHaveCSS('font-size', '16px');
  await expect(page.locator('[data-part=symbol-search] > div > span:last-of-type')).toHaveCSS('font-size', '16px');
  await matches(page).first().click();
  await expectLeft(page, 'AAPL');
});

test('a page that gives another search as soon as one is aborted gets no list after the field was left', async ({
  page,
}) => {
  await mountSearch(page);
  await field(page).focus();
  await ask(page, 'a');
  await page.evaluate(() => {
    const [first] = window.asked;
    first!.signal.addEventListener('abort', () =>
      window.searchApi.update({ search: async () => [{ symbol: 'LATE' }] }),
    );
    (document.activeElement as HTMLElement).blur();
  });
  await page.waitForTimeout(100);
  await expectLeft(page, 'TSLA');
  expect(await errors(page)).toEqual([]);
});

test('nothing listens to the page any more when the module has left', async ({ page }) => {
  await page.addInitScript(() => {
    const signals: AbortSignal[] = [];
    Object.assign(window, { signals });
    const { addEventListener } = document;
    document.addEventListener = (type: string, listener: EventListener, options?: AddEventListenerOptions) => {
      if (type === 'pointerdown' && options?.signal) {
        signals.push(options.signal);
      }
      addEventListener.call(document, type, listener, options);
    };
  });
  await mountSearch(page);
  const ended = () =>
    page.evaluate(() => (window as unknown as { signals: AbortSignal[] }).signals.map(({ aborted }) => aborted));
  expect(await ended()).toEqual([false]);
  await page.evaluate(() => window.chart.chart.update({ modules: [] }));
  expect(await ended()).toEqual([true]);
});

test.describe('on a touch screen', () => {
  const { viewport, hasTouch, deviceScaleFactor } = devices['iPhone 13'];
  test.use({ viewport, hasTouch, deviceScaleFactor });

  test('a tap on the chart or beside it closes the list and gives the field its name back', async ({ page }) => {
    await mountSearch(page, { width: 390 });
    const [x, y] = await onChart(page);
    for (const place of [
      [x, y],
      [x, y + 120],
    ] as const) {
      await field(page).tap();
      await nextFrame(page);
      await find(page, 'aa');
      await page.touchscreen.tap(...place);
      await expectLeft(page, 'TSLA');
    }
    expect(await symbol(page)).toBe('NASDAQ:TSLA');
  });
});
