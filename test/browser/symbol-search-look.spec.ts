// The field and the list of the symbol search: size, colors, languages, screen readers, touch and input methods.
import { devices, expect, test, type Page } from '@playwright/test';
import { nextFrame } from './chart-setup.ts';
import { errors } from './modules-setup.ts';
import {
  AAPL,
  answer,
  ask,
  asked,
  field,
  find,
  list,
  matches,
  mountSearch,
  MSFT,
  searching,
  status,
  symbol,
  XETRA,
} from './symbol-search-setup.ts';

const many = (count: number) =>
  Array.from({ length: count }, (_, i) => ({ symbol: `S${i}`, description: `Symbol ${i}` }));
const listbox = (page: Page) => page.getByRole('listbox');

test('roles, aria-expanded, aria-activedescendant, and a live message "Matches: 12"', async ({ page }) => {
  await mountSearch(page);
  const combobox = page.getByRole('combobox', { name: 'Search symbols' });
  await expect(combobox).toHaveAttribute('aria-expanded', 'false');
  await expect(combobox).toHaveAttribute('aria-autocomplete', 'list');
  await expect(status(page)).toHaveText('');
  await combobox.focus();
  await ask(page, 'a');
  await expect(status(page)).toHaveText('Loading');
  await expect(combobox).toHaveAttribute('aria-expanded', 'false');
  await answer(page, 0, [AAPL, ...many(11)]);
  await expect(combobox).toHaveAttribute('aria-expanded', 'true');
  await expect(status(page)).toHaveText('Matches: 12');
  await expect(combobox).toHaveAttribute('aria-controls', (await listbox(page).getAttribute('id'))!);
  await expect(listbox(page)).toHaveAccessibleName('Search symbols');
  await expect(matches(page).first()).toHaveAccessibleName('AAPL, NASDAQ, Apple Inc.');

  const active = () => combobox.getAttribute('aria-activedescendant');
  const selected = () =>
    matches(page).evaluateAll((all) => all.flatMap((each, i) => (each.ariaSelected === 'true' ? [i] : [])));
  expect([await active(), await selected()]).toEqual([null, []]);
  // Around the end in both directions.
  for (const [key, index] of [
    ['ArrowDown', 0],
    ['ArrowDown', 1],
    ['ArrowUp', 0],
    ['ArrowUp', 11],
    ['ArrowDown', 0],
  ] as const) {
    await page.keyboard.press(key);
    expect([await active(), await selected()]).toEqual([await matches(page).nth(index).getAttribute('id'), [index]]);
  }
  await page.keyboard.press('Escape');
  await expect(combobox).toHaveAttribute('aria-expanded', 'false');
  expect(await active()).toBeNull();
  await expect(status(page)).toHaveText('');
  // From below into a new list.
  await page.keyboard.press('ArrowDown');
  await expect.poll(async () => (await asked(page)).length).toBe(2);
  await answer(page, 1, many(3));
  await expect(matches(page)).toHaveCount(3);
  await page.keyboard.press('ArrowUp');
  expect(await selected()).toEqual([2]);
});

test('in Polish, also after a switch while the list is open', async ({ page }) => {
  await mountSearch(page, { polish: true });
  await expect(page.getByRole('combobox', { name: 'Szukaj instrumentu' })).toHaveValue('TSLA');
  await field(page).fill('');
  await expect(page.locator('[data-part=symbol-search]')).toHaveText('Szukaj instrumentu');
  await find(page, 'aa');
  await page.keyboard.press('ArrowDown');
  await expect(status(page)).toHaveText('Znaleziono: 3');
  const speak = (polish: boolean) =>
    page.evaluate((polish) => {
      const { language, pl } = window.harness;
      window.chart.chart.update({ modules: [window.searchModule, ...(polish ? [language(pl)] : [])] });
    }, polish);
  await speak(false);
  await expect(status(page)).toHaveText('Matches: 3');
  await expect(listbox(page)).toHaveAccessibleName('Search symbols');
  await expect(matches(page).first()).toHaveAttribute('aria-selected', 'true');
  await speak(true);
  await answer(page, await ask(page, 'x'), []);
  await expect(list(page)).toHaveText('Nie znaleziono instrumentu');
  await ask(page, 'y');
  await expect(list(page)).toHaveText('Ładowanie');
  await page.evaluate(() => window.asked.at(-1)!.fail(new Error('503')));
  await expect(list(page)).toHaveText('Wyszukiwanie nie powiodło się');
  await speak(false);
  await expect(list(page)).toHaveText('Search failed');
});

test('the options: delay, limit, placeholder, another search, and values that are not allowed', async ({ page }) => {
  await mountSearch(page, { search: { delay: 60_000, limit: 2, placeholder: 'Symbol or name' } });
  const placeholder = page.getByText('Symbol or name');
  await expect(placeholder).toBeHidden();
  await field(page).fill('');
  await expect(placeholder).toBeVisible();
  await page.keyboard.type('a');
  await expect(placeholder).toBeHidden();
  await page.waitForTimeout(300);
  expect(await asked(page)).toEqual([]);
  await page.evaluate(() => window.searchApi.update({ delay: 0 }));
  await answer(page, await ask(page, 'b'), many(5));
  await expect(matches(page)).toHaveCount(2);
  await expect(status(page)).toHaveText('First 2 matches');
  // The matches of the old search may be other instruments.
  await page.evaluate(() => {
    const other = window.harness.fakeSearch();
    window.asked = other.asked;
    window.searchApi.update({ search: other.search, limit: 4 });
  });
  await expect(matches(page)).toHaveCount(0);
  await expect.poll(() => asked(page)).toEqual(['ab']);
  await answer(page, 0, many(5));
  await expect(matches(page)).toHaveCount(4);
  await expect(page.evaluate(() => window.searchApi.update({ limit: 0, delay: 9 }))).rejects.toThrow('"limit"');
  await expect(page.evaluate(() => window.searchApi.update({ dely: 9 } as object))).rejects.toThrow('"dely"');
  await expect(matches(page)).toHaveCount(4);
  await page.evaluate(() => {
    (document.activeElement as HTMLElement).blur();
    window.searchApi.open();
  });
  await expect(field(page)).toBeFocused();
  expect(await field(page).evaluate((input: HTMLInputElement) => input.selectionEnd)).toBe(4);
  expect(await errors(page)).toEqual([]);
});

test('matches that look the same show their symbol', async ({ page }) => {
  await mountSearch(page);
  await field(page).focus();
  await find(page, 'a', [
    { symbol: 'US:A', name: 'A' },
    { symbol: 'DE:A', name: 'A' },
    { symbol: 'FR:A', name: 'A', exchange: 'Paris' },
  ]);
  await expect(matches(page)).toHaveText(['AUS:A', 'ADE:A', 'AParis']);
  await expect(matches(page).nth(1)).toHaveAccessibleName('A, DE:A');
});

test('a list that opens under the mouse chooses nothing for Enter', async ({ page }) => {
  await mountSearch(page);
  await field(page).focus();
  const box = (await field(page).boundingBox())!;
  await page.mouse.move(box.x + 60, box.y + box.height + 30);
  await find(page, 'a');
  await page.mouse.move(box.x + 65, box.y + box.height + 32);
  // The mouse has a color of its own.
  await expect(matches(page).first()).not.toHaveCSS('background-color', 'rgba(0, 0, 0, 0)');
  await page.keyboard.press('Enter');
  expect(await symbol(page)).toBe('NASDAQ:TSLA');
  await page.keyboard.press('ArrowDown');
  await page.keyboard.press('ArrowDown');
  await page.keyboard.press('Enter');
  expect(await symbol(page)).toBe('XETRA:AAPL');
});

test('a long list scrolls with the highlight, and the next one starts at its top', async ({ page }) => {
  await mountSearch(page, { height: 300 });
  await field(page).focus();
  await find(page, 'a', many(60));
  await expect(matches(page)).toHaveCount(50);
  const visible = (index: number) =>
    matches(page)
      .nth(index)
      .evaluate((row) => {
        const { top, bottom } = row.getBoundingClientRect();
        const { top: first, bottom: last } = row.parentElement!.getBoundingClientRect();
        return top >= first - 1 && bottom <= last + 1;
      });
  expect([await visible(0), await visible(49)]).toEqual([true, false]);
  await page.keyboard.press('ArrowUp');
  expect([await visible(0), await visible(49)]).toEqual([false, true]);
  await find(page, 'b', many(60));
  expect([await visible(0), await visible(49)]).toEqual([true, false]);
  // The Tab key goes on to the chart, and not into the list.
  await page.keyboard.press('Tab');
  await expect(page.locator('[role=group]')).toBeFocused();
  await expect(field(page)).toHaveValue('TSLA');
});

/** The contrast of the text of an element on this background. */
const contrast = (page: Page, selector: string, background: string) =>
  page
    .locator(selector)
    .first()
    .evaluate((element, background) => {
      const read = (css: string) => {
        const context = Object.assign(document.createElement('canvas'), { width: 1, height: 1 }).getContext('2d')!;
        context.fillStyle = css;
        context.fillRect(0, 0, 1, 1);
        return [...context.getImageData(0, 0, 1, 1).data].slice(0, 3);
      };
      const { color, opacity } = getComputedStyle(element);
      const under = read(background);
      const text = read(color).map((channel, i) => channel * Number(opacity) + under[i]! * (1 - Number(opacity)));
      const luminance = (rgb: number[]) => {
        const [r, g, b] = rgb.map((each) =>
          each / 255 <= 0.04045 ? each / 255 / 12.92 : ((each / 255 + 0.055) / 1.055) ** 2.4,
        );
        return 0.2126 * r! + 0.7152 * g! + 0.0722 * b!;
      };
      const [light, dark] = [luminance(text), luminance(under)].sort((a, b) => b - a);
      return (light! + 0.05) / (dark! + 0.05);
    }, background);

for (const theme of ['dark', 'light'] as const) {
  test(`${theme}: colors of the theme, contrast and a visible focus`, async ({ page }) => {
    await mountSearch(page, { theme });
    const { background } = await page.evaluate((theme) => window.harness[theme], theme);
    // Over the background of the chart: 5 % of the text on a dark one, and 10 % of it on that for what is chosen.
    const looks = {
      dark: {
        popover: 'rgb(27, 28, 31)',
        glass: 'rgba(27, 28, 31, 0.42)',
        accent: 'rgba(241, 241, 245, 0.1)',
        chosen: 'rgb(48, 49, 52)',
      },
      light: {
        popover: 'rgb(255, 255, 255)',
        glass: 'rgba(255, 255, 255, 0.48)',
        accent: 'rgba(26, 27, 34, 0.1)',
        chosen: 'rgb(232, 232, 233)',
      },
    };
    const { popover, glass, accent, chosen } = looks[theme];
    await expect(field(page)).toHaveCSS('outline-style', 'none');
    await field(page).focus();
    await expect(field(page)).toHaveCSS('outline-style', 'solid');
    await field(page).fill('');
    expect(await contrast(page, '[role=combobox]', background)).toBeGreaterThan(4.5);
    expect(await contrast(page, '[data-part=symbol-search] > div > span', background)).toBeGreaterThan(4.5);
    await find(page, 'a');
    await page.keyboard.press('ArrowDown');
    const color = (selector: string) =>
      page
        .locator(selector)
        .first()
        .evaluate((each) => getComputedStyle(each).backgroundColor);
    expect(await color('[data-part=symbol-list]')).toBe(glass);
    expect(await color('[role=option]')).toBe(accent);
    // The symbol, the exchange and the description, where the highlight is and where it is not.
    for (let i = 1; i <= 3; i++) {
      expect(await contrast(page, `[role=option]:first-child span:nth-child(${i})`, chosen)).toBeGreaterThan(4.5);
      expect(await contrast(page, `[role=option]:last-child span:nth-child(${i})`, popover)).toBeGreaterThan(4.5);
    }
    // Another theme while the list is open.
    const other = theme === 'dark' ? ('light' as const) : ('dark' as const);
    await page.evaluate((theme) => window.chart.setLook({ theme }), other);
    expect(await color('[role=option]')).toBe(looks[other].accent);
    expect(await color('[data-part=symbol-list]')).toBe(looks[other].glass);
  });
}

test('at 320 px: inside the page behind another element, 24 px targets, also under a CSS reset', async ({ page }) => {
  await page.setViewportSize({ width: 320, height: 400 });
  await mountSearch(page, { width: 320, height: 300, polish: true });
  await page.evaluate(() => {
    document.body.style.margin = '0';
    const element = document.createElement('div');
    Object.assign(element.style, { width: '110px', height: '24px' });
    window.chart.chart.update({ modules: [window.harness.study('menu', { element }), window.searchModule] });
  });
  await page.addStyleTag({
    content: `* { box-sizing: content-box; margin: 0; padding: 0; border: 0; text-align: right }
      div { position: static; line-height: 3; float: left } input { min-width: 0; height: 5px; background: red } :focus { outline: 0 }`,
  });
  await field(page).focus();
  const long = {
    symbol: 'X',
    name: 'BTCUSDT-PERPETUAL-2026-12-25',
    description: 'x'.repeat(200),
    exchange: 'A very long exchange',
  };
  await find(page, 'a', [long, ...many(30)]);
  const input = (await field(page).boundingBox())!;
  const box = (await list(page).boundingBox())!;
  await expect(field(page)).toHaveCSS('outline-style', 'solid');
  // Behind the other element, and not below it.
  expect(input.x).toBeGreaterThan(110);
  expect(input.height).toBeGreaterThanOrEqual(24);
  expect(box.x).toBeGreaterThanOrEqual(0);
  expect(box.x + box.width).toBeLessThanOrEqual(320);
  expect(box.width).toBeGreaterThan(280);
  expect(box.y).toBeGreaterThanOrEqual(input.y + input.height);
  expect(box.y + box.height).toBeLessThanOrEqual(300);
  for (const row of await matches(page).all()) {
    expect((await row.boundingBox())!.height).toBeGreaterThanOrEqual(24);
  }
  const overflow = await listbox(page).evaluate((each) => [
    each.scrollWidth - each.clientWidth,
    each.scrollHeight > each.clientHeight,
  ]);
  expect(overflow).toEqual([0, true]);
  expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBe(320);
});

test('in a shadow root', async ({ page }) => {
  await mountSearch(page);
  await page.evaluate(() => {
    const { box } = window.chart;
    const host = document.createElement('div');
    box.replaceWith(host);
    host.attachShadow({ mode: 'open' }).append(box);
  });
  await field(page).click();
  await nextFrame(page);
  await page.keyboard.type('aa');
  await expect(field(page)).toHaveValue('aa');
  await answer(page, await searching(page, 'aa'), [AAPL, XETRA]);
  await page.keyboard.press('ArrowDown');
  await page.keyboard.press('Enter');
  expect(await symbol(page)).toBe('NASDAQ:AAPL');
  await page.keyboard.type('m');
  await expect(field(page)).toHaveValue('m');
  await page.locator('canvas[data-layer=overlay]').click();
  await expect(field(page)).toHaveValue('AAPL');
});

test('an input method: its text is searched like any other, and its keys pick nothing', async ({
  page,
  browserName,
}) => {
  await mountSearch(page);
  await field(page).focus();
  const session = browserName === 'chromium' ? await page.context().newCDPSession(page) : null;
  // Chromium composes for real. The others get the events, in the order in which Firefox sends them.
  let base = '';
  const compose = async (text: string) => {
    if (session) {
      return void (await session.send('Input.imeSetComposition', {
        text,
        selectionStart: text.length,
        selectionEnd: text.length,
      }));
    }
    await field(page).evaluate((input: HTMLInputElement, text) => {
      if (input.dataset.composing !== 'true') {
        input.dispatchEvent(new CompositionEvent('compositionstart'));
      }
      input.dataset.composing = 'true';
      input.value = text;
      input.dispatchEvent(new InputEvent('input', { isComposing: true, data: text }));
    }, base + text);
  };
  const commit = async (text: string) => {
    base = text;
    if (session) {
      return void (await session.send('Input.insertText', { text }));
    }
    await field(page).evaluate((input: HTMLInputElement, text) => {
      input.value = text;
      input.dataset.composing = '';
      input.dispatchEvent(new CompositionEvent('compositionend', { data: text }));
      input.dispatchEvent(new InputEvent('input', { data: text }));
    }, text);
  };
  /** The Enter that takes a candidate of the input method, as Chromium and as Safari send it. */
  const enter = () =>
    field(page).evaluate((input) =>
      [{ isComposing: true }, { keyCode: 229 }].map((init) => {
        const event = new KeyboardEvent('keydown', { key: 'Enter', cancelable: true, bubbles: true, ...init });
        input.dispatchEvent(event);
        return event.defaultPrevented;
      }),
    );
  await compose('と');
  await compose('とよ');
  // What the chart does meanwhile does not break it off.
  await page.evaluate(() => window.chart.chart.update({ symbol: 'NASDAQ:NVDA' }));
  await nextFrame(page);
  await compose('とよた');
  await expect(field(page)).toHaveValue('とよた');
  // Keyboards of phones compose every word, and nobody types a space after a symbol.
  await answer(page, await searching(page, 'とよた'), [AAPL]);
  await expect(matches(page)).toHaveCount(1);
  await commit('トヨタ');
  await answer(page, await searching(page, 'トヨタ'), [MSFT]);
  await page.keyboard.press('ArrowDown');
  expect(await enter()).toEqual([false, false]);
  expect(await symbol(page)).toBe('NASDAQ:NVDA');
  const waits = await page.evaluateHandle(() => {
    const waits: (number | undefined)[] = [];
    const { setTimeout } = window;
    window.setTimeout = ((run: () => void, ms?: number) => (waits.push(ms), setTimeout(run, ms))) as typeof setTimeout;
    return waits;
  });
  await compose('a');
  await expect(matches(page)).toHaveCount(0);
  await answer(page, await searching(page, 'トヨタa'), [AAPL]);
  // The delay of any other text. The longer ones belong to the chart: the next close of a bar, for one.
  expect((await waits.jsonValue()).filter((ms = 0) => ms < 1000)).toEqual([10]);
  await matches(page).first().click();
  // The end of a composition that the pick broke off can be told after it.
  const send = (...types: string[]) =>
    field(page).evaluate(
      (input, types) => types.forEach((type) => input.dispatchEvent(new CompositionEvent(type))),
      types,
    );
  await send('compositionend', 'input');
  await nextFrame(page);
  await expect(field(page)).toHaveValue('AAPL');
  await expect(list(page)).toBeHidden();
  expect(await symbol(page)).toBe('NASDAQ:AAPL');
  // Nor does the chart break one off between its start and the first letter.
  await send('compositionstart');
  await page.evaluate(() => window.chart.chart.update({ symbol: 'NASDAQ:NVDA' }));
  await nextFrame(page);
  await expect(field(page)).toHaveValue('AAPL');
  await send('compositionend');
  await expect(field(page)).toHaveValue('NVDA');
});

test.describe('on a touch screen', () => {
  const { viewport, hasTouch, deviceScaleFactor } = devices['iPhone 13'];
  test.use({ viewport, hasTouch, deviceScaleFactor });

  test('a tap on a match on a touch screen', async ({ page }) => {
    await mountSearch(page, { width: 390 });
    const before = await page.evaluate(() => window.states.length);
    await field(page).tap();
    await expect(field(page)).toBeFocused();
    await nextFrame(page);
    await find(page, 'aa', [AAPL, XETRA, ...many(20)]);
    expect((await asked(page))[0]).toBe('aa');
    await matches(page).nth(1).tap();
    await expect.poll(() => symbol(page)).toBe('XETRA:AAPL');
    await expect(list(page)).toBeHidden();
    await expect(field(page)).toHaveValue('AAPL');
    expect(await page.evaluate(() => window.states.length)).toBeGreaterThan(before);
    // Where the finger is the main pointer, the keyboard on the screen makes room, and iOS does not zoom.
    const touch = await page.evaluate(() => matchMedia('(pointer: coarse)').matches);
    if (touch) {
      await expect(field(page)).not.toBeFocused();
      // The name is larger, and 16 px is the least.
      await expect(field(page)).toHaveCSS('font-size', '17px');
    }
    // The tap was for the list and not for the crosshair of the chart under it.
    const crosshair = await page.evaluate(
      () => (window.chart.chart as unknown as { controls: { crosshair: object | null } }).controls.crosshair,
    );
    expect(crosshair).toBeNull();
    test.info().annotations.push({ type: 'pointer: coarse', description: String(touch) });
  });
});
