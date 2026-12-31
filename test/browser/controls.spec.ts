// How buttons, fields and popups look, in the chart and in our modules: colors and sizes, and that nothing of the page gets in.
import { expect, test, type Page } from '@playwright/test';
import { nextFrame, open } from './chart-setup.ts';
import {
  css,
  form,
  legendButtons,
  list,
  menu,
  mountControls,
  opener,
  openForm,
  openMenu,
  openSearch,
  retry,
  search,
} from './controls-setup.ts';

const TEXT = 'rgb(241, 241, 245)';
const share = (opacity: number) => `rgba(241, 241, 245, ${opacity})`;
const [RING, HALO, DOWN, POPOVER, MUTED] = [
  'rgb(180, 161, 255)',
  'rgba(180, 161, 255, 0.4)',
  'rgb(240, 105, 122)',
  'rgb(27, 28, 31)',
  'rgb(183, 183, 187)',
] as const;
/** A popup lets the chart shine through. */
const [GLASS, EDGE] = ['rgba(27, 28, 31, 0.42)', 'rgba(255, 255, 255, 0.3)'] as const;
const ACCENT = share(0.1);
const NONE = 'rgba(0, 0, 0, 0)';

test('the defaults of the dark theme on every control', async ({ page }) => {
  await mountControls(page);
  const rest = ['border-top-color', 'background-color', 'color', 'outline-style'];
  expect(await css(opener(page), ...rest)).toEqual([share(0.14), share(0.07), TEXT, 'none']);
  // A name while nobody types.
  expect(await css(search(page), ...rest)).toEqual([NONE, NONE, TEXT, 'none']);
  // An icon alone has neither border nor fill until the mouse is on it.
  expect(await css(legendButtons(page), ...rest)).toEqual([NONE, NONE, MUTED, 'none']);
  // It takes the mouse once that is over its row.
  await page.locator('[data-part=legend-row]', { hasText: 'MACD' }).hover({ position: { x: 3, y: 5 }, force: true });
  await legendButtons(page).first().hover();
  expect(await css(legendButtons(page), ...rest)).toEqual([NONE, ACCENT, TEXT, 'none']);
  await opener(page).hover();
  expect(await css(opener(page), ...rest)).toEqual([share(0.14), ACCENT, TEXT, 'none']);
  await page.mouse.move(400, 300);
  expect(await css(opener(page), 'background-color')).toEqual([share(0.07)]);

  await openMenu(page);
  expect(await css(menu(page), 'box-shadow')).not.toEqual(['none']);
  // Its popup is open.
  expect(await css(opener(page), 'background-color')).toEqual([ACCENT]);
  expect(await css(menu(page), 'border-top-color', 'background-color', 'color')).toEqual([EDGE, GLASS, TEXT]);
  expect(await css(menu(page), 'backdrop-filter')).toEqual(['blur(11px) saturate(2) brightness(0.65)']);
  await page.keyboard.press('Escape');
  // Reached with the keyboard: a border that can be seen, and a halo around it.
  const focus = ['border-top-color', 'outline-style', 'outline-width', 'outline-color'];
  expect(await css(opener(page), ...focus)).toEqual([RING, 'solid', '3px', HALO]);

  await openForm(page);
  const [wrong, right] = [form(page).locator('input').nth(0), form(page).locator('input').nth(1)];
  expect(await css(wrong, ...focus)).toEqual([DOWN, 'solid', '3px', 'rgba(240, 105, 122, 0.4)']);
  expect(await css(right, ...focus.slice(0, 2))).toEqual([share(0.22), 'none']);
  const reason = page.getByText('The fast length has to be below the slow one');
  // Red would be too faint on glass, and the border is red.
  expect(await css(reason, 'color')).toEqual([TEXT]);
  // Under its field.
  expect((await reason.boundingBox())!.y).toBeGreaterThan((await wrong.boundingBox())!.y + 27);
  await right.focus();
  expect(await css(wrong, ...focus.slice(0, 2))).toEqual([DOWN, 'none']);
});

test('another theme while a popup is open: the same elements, new colors in one frame', async ({ page }) => {
  await mountControls(page);
  const look = () =>
    page.evaluate(() => {
      const parts = [
        ...window.chart.box.querySelectorAll<HTMLElement>(
          '[data-part=top-row] *:not(path), [data-part=legend-row] button',
        ),
      ];
      const seen = (window as unknown as { parts?: HTMLElement[] }).parts ?? parts;
      Object.assign(window, { parts });
      return {
        same: parts.length === seen.length && parts.every((part, i) => part === seen[i]),
        colors: parts.map((part) => {
          const { color, backgroundColor, borderTopColor, outlineColor, stroke } = getComputedStyle(part);
          return [color, backgroundColor, borderTopColor, outlineColor, stroke].join();
        }),
      };
    });
  const change = (name: 'dark' | 'light') =>
    page.evaluate(async (name) => {
      window.setTheme(name);
      await new Promise(requestAnimationFrame);
    }, name);
  for (const show of [openForm, openMenu, openSearch]) {
    await show(page);
    await nextFrame(page);
    await page.evaluate(() => Object.assign(window, { parts: undefined }));
    const before = await look();
    await change('light');
    const light = await look();
    expect(light.same).toBe(true);
    // None is left with a color of the dark one.
    const dark = /241, 241, 245|180, 161, 255|27, 28, 31|183, 183, 187|240, 105, 122/;
    expect(before.colors.filter((each) => dark.test(each)).length).toBeGreaterThan(5);
    expect(light.colors.filter((each) => dark.test(each))).toEqual([]);
    await change('dark');
    expect(await look()).toEqual({ same: true, colors: before.colors });
    await page.keyboard.press('Escape');
  }
});

test('a button of the page with its own rules for button and input does not change ours', async ({ page }) => {
  const rules = `button, input { all: unset; background: red; border: 5px solid lime; border-radius: 0; color: red; font: 30px serif;
      text-transform: uppercase; letter-spacing: 3px; box-shadow: 0 0 9px red; opacity: 0.5; width: 100%; height: 90px; margin: 9px; visibility: visible }
    button:hover, input:hover { background: red } button:focus, input:focus-visible { outline: 9px solid red; box-shadow: none }
    svg, path { fill: red; stroke: lime; width: 90px; height: 90px; color: lime; opacity: 0.5; transform: scale(2); transition: all 1s }`;
  const styles = (selector: string) =>
    page.locator(selector).evaluateAll((parts) =>
      parts.map((part) => {
        const { width, height } = part.getBoundingClientRect();
        const style = getComputedStyle(part);
        return [part.tagName, width, height, ...[...style].map((name) => `${name}: ${style.getPropertyValue(name)}`)];
      }),
    );
  const check = async (selector: string, least: number) => {
    await nextFrame(page);
    const before = await styles(selector);
    expect(before.length).toBeGreaterThanOrEqual(least);
    const own = await page.evaluateHandle(() => document.body.appendChild(document.createElement('button')));
    const tag = await page.addStyleTag({ content: rules });
    // The page has them.
    expect(await own.evaluate((each) => getComputedStyle(each).borderTopWidth)).toBe('5px');
    const after = await styles(selector);
    expect(after.map((style, i) => style.filter((value, j) => value !== before[i]![j]))).toEqual(before.map(() => []));
    await tag.evaluate((each) => (each as HTMLElement).remove());
    await own.evaluate((each) => each.remove());
  };
  const parts = ['button', 'button *', 'input', '[data-part=symbol-search] svg *']
    .map((part) => `.chart-box ${part}`)
    .join();
  const mark = () => page.evaluate(() => window.chart.box.classList.add('chart-box'));
  await mountControls(page);
  await mark();
  await openForm(page);
  await openMenu(page);
  // The search, the menu with four items, the form with seven fields and two buttons, and those in the legend.
  await check(parts, 20);
  // The button behind the rows is hidden while all of them fit.
  const line = page.locator('.chart-box [data-part=legend-action] path');
  expect(await css(line, 'fill', 'stroke')).toEqual(['none', MUTED]);
  // What takes back the rules of the page takes the shape as well, where that is a property of CSS.
  for (const each of await line.all()) {
    expect(await each.evaluate((path: SVGPathElement) => path.getBBox().width)).toBeGreaterThan(5);
  }
  await mountControls(page, { failed: true });
  await mark();
  await check('.chart-box button:text("Retry")', 1);
});

test('a button in a row that is cut, or that waits for the mouse, stays out of the way', async ({ page }) => {
  await mountControls(page);
  const button = legendButtons(page).first();
  await page.mouse.move(400, 400);
  expect(await css(button, 'pointer-events')).toEqual(['none']);
  // Too low for a row below the prices.
  await page.evaluate(() => (window.chart.box.style.height = '100px'));
  await nextFrame(page);
  expect(await css(page.locator('[data-part=legend-row]').last(), 'visibility')).toEqual(['hidden']);
  expect(await css(legendButtons(page).last(), 'visibility')).toEqual(['hidden']);
});

for (const [name, value] of [
  ['visibility', 'hidden'],
  ['pointer-events', 'none'],
] as const) {
  test(`a page that hides the chart with ${name}, as in an inactive tab: its controls go too, and take no click`, async ({
    page,
  }) => {
    await mountControls(page);
    // Not by their roles, which nothing hidden has.
    const parts = ['[data-part=top-row] button', '[data-part=top-row] input', '[data-part=legend-action]'].map((part) =>
      page.locator(part),
    );
    const { x, y, width, height } = (await opener(page).boundingBox())!;
    const middle = [x + width / 2, y + height / 2] as const;
    const isHit = () => page.evaluate(([x, y]) => window.chart.box.contains(document.elementFromPoint(x, y)), middle);
    expect(await isHit()).toBe(true);
    await page.evaluate(([name, value]) => window.chart.box.style.setProperty(name, value), [name, value] as const);
    for (const part of parts) {
      expect(await css(part, name)).toEqual([value]);
    }
    expect(await isHit()).toBe(false);
    await page.mouse.click(...middle);
    await page.evaluate((name) => window.chart.box.style.removeProperty(name), name);
    await expect(opener(page)).toBeVisible();
    await expect(menu(page)).toHaveCount(0);
  });
}

test('prefers-contrast: more gives fields and buttons the ring color', async ({ page }) => {
  await page.emulateMedia({ contrast: 'more' });
  await mountControls(page);
  const border = 'border-top-color';
  expect(await css(opener(page), border)).toEqual([RING]);
  await openMenu(page);
  expect(await css(menu(page), border)).toEqual([RING]);
  await openForm(page);
  expect(await css(form(page).locator('input').nth(1), border)).toEqual([RING]);
  // While the chart is there, and with another theme.
  await page.emulateMedia({ contrast: 'no-preference' });
  await expect.poll(() => css(opener(page), border)).toEqual([share(0.14)]);
  await page.evaluate(() => window.setTheme('light', { ring: '#ff0000' }));
  expect(await css(opener(page), border)).toEqual(['rgba(26, 27, 34, 0.14)']);
  await page.emulateMedia({ contrast: 'more' });
  await expect.poll(() => css(opener(page), border)).toEqual(['rgb(255, 0, 0)']);
});

test('more contrast or less transparency: popups are solid, also while one is open', async ({ page }) => {
  await mountControls(page);
  await openMenu(page);
  const look = () => css(menu(page), 'background-color', 'backdrop-filter');
  const glass = await look();
  expect(glass[0]).toBe(GLASS);
  await page.emulateMedia({ contrast: 'more' });
  await expect.poll(look).toEqual([POPOVER, 'none']);
  await page.emulateMedia({ contrast: 'no-preference' });
  await expect.poll(look).toEqual(glass);
  // Without it in the theme there is none either.
  await page.evaluate(() => window.setTheme('dark', { glass: false }));
  expect(await look()).toEqual([POPOVER, 'none']);
});

test('prefers-reduced-motion: no animation', async ({ page }) => {
  /** The opacity of each popup in the frame in which it opens, and how long it takes to be there. */
  const fades = async () => {
    await page.evaluate(() => {
      const fades: unknown[] = [];
      Object.assign(window, { fades });
      const { animate } = Element.prototype;
      Element.prototype.animate = function (frames, options) {
        fades.push([this.role ?? this.getAttribute('data-part'), frames, options]);
        return animate.call(this, frames, options);
      };
    });
    await openMenu(page);
    await openForm(page);
    await openSearch(page);
    return page.evaluate(() => (window as unknown as { fades: unknown[] }).fades);
  };
  await page.emulateMedia({ reducedMotion: 'reduce' });
  await mountControls(page);
  expect(await fades()).toEqual([]);
  await page.emulateMedia({ reducedMotion: 'no-preference' });
  await mountControls(page);
  const fade = [{ opacity: [0, 1] }, 100];
  // The list only when it opens, and not again when it goes from "Loading" to its matches.
  expect(await fades()).toEqual([
    ['menu', ...fade],
    ['dialog', ...fade],
    ['symbol-list', ...fade],
  ]);
  await page.keyboard.press('Escape');
  // Gone at once.
  expect(await css(list(page), 'display')).toEqual(['none']);
});

test('Retry, legend buttons, menu, form and search take radius and colors from theme.controls', async ({ page }) => {
  const controls = {
    popover: '#102030',
    border: '#203040',
    input: '#304050',
    accent: '#405060',
    mutedForeground: '#aabbcc',
    ring: '#ffcc00',
    destructive: '#ff88aa',
    radius: 4,
  };
  const [popover, border, , accent, muted, ring, destructive] = [
    'rgb(16, 32, 48)',
    'rgb(32, 48, 64)',
    'rgb(48, 64, 80)',
    'rgb(64, 80, 96)',
    'rgb(170, 187, 204)',
    'rgb(255, 204, 0)',
    'rgb(255, 136, 170)',
  ];
  const look = ['border-top-color', 'border-top-left-radius'];
  await mountControls(page, { controls, failed: true });
  expect(await css(retry(page), ...look)).toEqual([border, '4.5px']);
  await retry(page).hover();
  expect(await css(retry(page), 'background-color')).toEqual([accent]);

  await mountControls(page, { controls });
  expect(await css(search(page), ...look)).toEqual([NONE, '4.5px']);
  expect(await css(opener(page), ...look)).toEqual([border, '4.5px']);
  // Inside of a popup they run along with its corners.
  expect(await css(legendButtons(page), 'color', 'border-top-left-radius')).toEqual([muted, '4.5px']);
  await openMenu(page);
  expect(await css(menu(page), 'background-color', ...look)).toEqual([popover, border, '4px']);
  const item = page.getByRole('menuitem');
  expect(await css(item, 'background-color', 'outline-color', 'border-top-left-radius')).toEqual([accent, ring, '0px']);
  await page.keyboard.press('Escape');
  await openForm(page);
  expect(await css(form(page), 'background-color', ...look)).toEqual([popover, border, '4px']);
  expect(await css(form(page).locator('input'), ...look)).toEqual([destructive, '0px']);
  expect(await css(form(page).getByRole('button', { name: 'Reset' }), ...look)).toEqual([border, '4.5px']);
  expect(await css(form(page).getByRole('button', { name: 'Close' }), 'color', 'border-top-left-radius')).toEqual([
    muted,
    '4.5px',
  ]);
  await openSearch(page);
  expect(await css(search(page), ...look)).toEqual([ring, '4.5px']);
  expect(await css(list(page), 'background-color', ...look)).toEqual([popover, border, '4px']);
  expect(await css(page.getByRole('option').locator('span').nth(1), 'color')).toEqual([muted]);
});

test('sizes with a mouse: a control 36 px, an item with a description 48, an icon 24, and the row above the chart 56', async ({
  page,
}) => {
  for (const polish of [false, true]) {
    await mountControls(page, { width: 320, polish });
    expect((await page.locator('[data-part=top-row]').boundingBox())!.height).toBe(56);
  }
  await mountControls(page);
  await openForm(page);
  await openMenu(page);
  expect(await heights(page)).toEqual({
    row: 56,
    search: 36,
    opener: 36,
    icon: 24,
    close: 24,
    reset: 36,
    fields: [28],
    items: [48],
  });
  await openSearch(page);
  expect((await search(page).boundingBox())!.width).toBe(176);
  expect(new Set(await boxHeights(page, 'option'))).toEqual(new Set([34]));
  expect(await css(opener(page), 'font-size', 'font-weight')).toEqual(['13px', '500']);
  expect(await css(search(page), 'font-size', 'font-weight')).toEqual(['13px', '400']);
});

test.describe('touch', () => {
  test.use({ hasTouch: true });

  test('on a touch screen a control is 36 px high, one in the dock 48, and an item with a description 48', async ({
    page,
    browserName,
  }) => {
    // Playwright gives the others a finger, but their media queries do not know of it.
    if (browserName !== 'chromium') {
      await page.addInitScript(() => {
        const real = window.matchMedia.bind(window);
        window.matchMedia = (query) => real(query === '(any-pointer: coarse)' ? 'all' : query);
      });
    }
    await mountControls(page, { width: 320, height: 640 });
    await openForm(page);
    await openMenu(page);
    expect(await heights(page)).toEqual({
      row: 56,
      search: 36,
      opener: 48,
      icon: 32,
      close: 32,
      reset: 48,
      fields: [36],
      items: [48],
    });
    await openSearch(page);
    expect(new Set(await boxHeights(page, 'option'))).toEqual(new Set([44]));
    // A text on one line stands in the middle of it.
    const middles = await page
      .getByRole('option')
      .first()
      .evaluate((row) =>
        [row, row.firstElementChild!].map((part) => {
          const { top, bottom } = part.getBoundingClientRect();
          return (top + bottom) / 2;
        }),
      );
    expect(middles[1]).toBeCloseTo(middles[0]!, 0);
  });
});

const boxHeights = (page: Page, role: 'menuitem' | 'option') =>
  page.getByRole(role).evaluateAll((all) => all.map((each) => each.getBoundingClientRect().height));

async function heights(page: Page) {
  const { box, ...singles } = await page.evaluate(() => {
    const height = (part: Element) => part.getBoundingClientRect().height;
    const one = (selector: string) => height(document.querySelector(selector)!);
    const fields = [...document.querySelectorAll('[role=dialog] input')].map(height);
    return {
      row: one('[data-part=top-row]'),
      search: one('[role=combobox]'),
      opener: one('[aria-haspopup=menu]'),
      icon: one('[data-part=legend-action]'),
      close: one('[role=dialog] [aria-label=Close]'),
      reset: one('[role=dialog] button:not([aria-label])'),
      box: fields,
    };
  });
  return { ...singles, fields: [...new Set(box)], items: [...new Set(await boxHeights(page, 'menuitem'))] };
}

test('what Enter would take can be told from what the mouse is on', async ({ page, browserName }) => {
  await mountControls(page);
  const marks = (role: 'option' | 'menuitem') =>
    page.getByRole(role).evaluateAll((all) =>
      all.slice(0, 3).map((each) => {
        const { backgroundColor, outlineStyle, outlineWidth, outlineColor } = getComputedStyle(each);
        return [backgroundColor, outlineStyle === 'none' ? '' : `${outlineWidth} ${outlineColor}`];
      }),
    );
  await openSearch(page);
  await page.keyboard.press('ArrowDown');
  await page.getByRole('option').nth(1).hover();
  expect(await marks('option')).toEqual([
    [ACCENT, `1px ${RING}`],
    [ACCENT, ''],
    [NONE, ''],
  ]);
  await page.keyboard.press('Escape');
  // In the menu the focus goes with the mouse, so both are the same one.
  await openMenu(page);
  await page.getByRole('menuitem').nth(1).hover();
  expect(await marks('menuitem')).toEqual([
    [NONE, ''],
    [ACCENT, `1px ${RING}`],
    [NONE, ''],
  ]);
  await page.keyboard.press('Escape');

  if (browserName !== 'chromium') {
    return; // Playwright emulates forced colors only there.
  }
  await page.emulateMedia({ forcedColors: 'active' });
  await openSearch(page);
  await page.keyboard.press('ArrowDown');
  await page.getByRole('option').nth(1).hover();
  const [taken, hovered] = await marks('option');
  expect(taken![1]).toMatch(/^1px rgb\(/);
  expect(hovered![1]).toBe('');
  // The focus is an outline too, in a color that the system has chosen and that is not translucent.
  await page.keyboard.press('Escape');
  for (const part of [search(page), opener(page), legendButtons(page).first()]) {
    await part.focus();
    const [style, color] = await css(part, 'outline-style', 'outline-color');
    expect([style, color]).toEqual(['solid', expect.stringMatching(/^rgb\(/)]);
  }
});

test('the list of the search lies over the settings, so the exchange of every match can be read and pressed', async ({
  page,
}) => {
  for (const width of [800, 320]) {
    await mountControls(page, { width });
    await openForm(page);
    await openSearch(page);
    await expect(form(page)).toBeVisible();
    const covered = await page.getByRole('option').evaluateAll((rows) =>
      rows.map((row) => {
        const { left, right, top, bottom } = row.getBoundingClientRect();
        return [left + 10, (left + right) / 2, right - 20].filter(
          (x) => !row.contains(document.elementFromPoint(x, (top + bottom) / 2)),
        ).length;
      }),
    );
    expect(covered).toEqual([0, 0, 0, 0]);
  }
});

test('the placeholder stands where the typed text begins', async ({ page }) => {
  await mountControls(page);
  await search(page).fill('');
  const [typed, shown] = await page.locator('[data-part=symbol-search]').evaluate((each) => {
    const input = each.querySelector('input')!;
    const { borderLeftWidth, paddingLeft } = getComputedStyle(input);
    return [
      input.getBoundingClientRect().left + parseFloat(borderLeftWidth) + parseFloat(paddingLeft),
      each.querySelector('span:last-of-type')!.getBoundingClientRect().left,
    ];
  });
  expect(shown).toBe(typed);
});

test('a translucent background of the theme: the page is not seen through the row above the chart', async ({
  page,
}) => {
  await mountControls(page, { colors: { background: 'rgba(16, 17, 20, 0.7)' } });
  // On black, as the chart paints it and as the colors of the controls are chosen for.
  for (const part of ['[data-part=top-row]', '[data-part=top-row] + div']) {
    expect(await css(page.locator(part), 'background-color', 'color-scheme')).toEqual(['rgb(11, 12, 14)', 'dark']);
  }
});

test('color-scheme follows the theme, on the chart and on the row above it', async ({ page }) => {
  await mountControls(page);
  const schemes = async () => [
    await css(page.locator('[data-part=top-row]'), 'color-scheme'),
    await css(page.locator('[data-part=top-row] + div'), 'color-scheme'),
    await css(search(page), 'color-scheme'),
  ];
  // The field has the value of the row: it goes past what the reset of a control takes back.
  expect(await schemes()).toEqual([['dark'], ['dark'], ['dark']]);
  await page.evaluate(() => window.setTheme('light'));
  expect(await schemes()).toEqual([['light'], ['light'], ['light']]);
});

test('an answer with more matches than limit says so, for the eye and for screen readers', async ({ page }) => {
  await mountControls(page, { limit: 3 });
  await openSearch(page);
  const status = page.locator('[data-part=symbol-search] > [role=status]');
  const last = list(page).locator('> :last-child');
  await expect(status).toHaveText('First 3 matches');
  await expect(last).toHaveText('First 3 matches');
  expect(await css(last, 'color')).toEqual([TEXT]);
  // Below the matches, and none of them: the highlight goes from the last match to the first.
  expect((await last.boundingBox())!.y).toBeGreaterThanOrEqual(
    (await page.getByRole('option').last().boundingBox())!.y + 32,
  );
  await expect(page.getByRole('option')).toHaveCount(3);
  await expect(page.getByRole('listbox').getByText('First 3')).toHaveCount(0);
  for (let i = 0; i < 4; i++) {
    await page.keyboard.press('ArrowDown');
  }
  await expect(page.getByRole('option').first()).toHaveAttribute('aria-selected', 'true');
  await last.click();
  await expect(search(page)).toHaveValue('aa');
  // Exactly as many as fit are all there are.
  await mountControls(page, { limit: 4 });
  await openSearch(page);
  await expect(status).toHaveText('Matches: 4');
  await expect(last).toBeHidden();
  await mountControls(page, { limit: 3, polish: true });
  await openSearch(page);
  await expect(last).toHaveText('Pierwsze wyniki: 3');
});

test('a strict CSP reports nothing', async ({ page }) => {
  await page.goto('/test/browser/csp.html?modules');
  await page.waitForFunction(() => document.body.dataset.drawn === 'true');
  await openMenu(page);
  await openForm(page);
  await openSearch(page);
  // They are there, with their look.
  expect(await css(list(page), 'background-color', 'position')).toEqual([GLASS, 'absolute']);
  expect(await css(form(page), 'background-color', 'position')).toEqual([GLASS, 'absolute']);
  expect(await page.evaluate(() => document.body.dataset.violations ?? '')).toBe('');
});

test('without modules the picture is the one of before', async ({ page }) => {
  // That no PNG of a chart alone has changed is what the screenshots in chart.spec.ts and others check.
  await open(page);
  const pictures = await page.evaluate(async () => {
    const { harness } = window;
    const controls = {
      popover: '#ff0000',
      border: '#ff0000',
      accent: '#ff0000',
      accentForeground: '#ff0000',
      ring: '#ff0000',
      radius: 20,
    };
    const charts = [harness.dark, { ...harness.dark, controls }].map((theme) =>
      harness.mount({ bare: true, chart: { modules: [harness.theme(theme)] } }),
    );
    charts.push(harness.mount({ bare: true }));
    while (!charts.every(({ canvas }) => harness.count(canvas('base'), harness.dark.up))) {
      await new Promise(requestAnimationFrame);
    }
    await new Promise(requestAnimationFrame);
    return charts.map(({ box, canvas }) => [
      canvas('base').toDataURL() + canvas('overlay').toDataURL(),
      box.textContent,
      box.querySelectorAll('*').length,
    ]);
  });
  expect(pictures[1]).toEqual(pictures[0]);
  expect(pictures[2]).toEqual(pictures[0]);
});
