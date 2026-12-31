// The list that a button above the chart opens: choices, groups, reasons, the keys and the focus.
import { expect, test, type Locator, type Page } from '@playwright/test';
import { CHECK } from '../../src/controls/icons.ts';
import { nextFrame, openFrame } from './chart-setup.ts';
import {
  item,
  menu,
  mountMenus,
  openWith,
  picked,
  scaleButton,
  scales,
  showMenu,
  typeButton,
  TYPES,
  WITH_BARS,
} from './menu-setup.ts';

const middle = async (part: Locator) => {
  const { x, y, width, height } = (await part.boundingBox())!;
  return [x + width / 2, y + height / 2] as const;
};

test('roles, groups and names', async ({ page }) => {
  await mountMenus(page);
  await openWith(page, typeButton(page));
  await expect(menu(page)).toMatchAriaSnapshot(`
    - menu "Chart type":
      - menuitemradio "Candles"
      - menuitemradio "Bars"
      - menuitemradio "Line" [checked]
      - 'menuitemradio "Dots Dots: error" [disabled]'
  `);
  // One group needs no name, no line and no element.
  await expect(menu(page).locator('[role=group], [role=separator]')).toHaveCount(0);
  await page.keyboard.press('Escape');
  await openWith(page, scaleButton(page));
  await expect(menu(page)).toMatchAriaSnapshot(`
    - menu "Price scale":
      - group:
        - menuitemcheckbox "Logarithmic"
      - separator
      - group:
        - menuitemradio "Price" [checked]
        - menuitemradio "Percent"
        - menuitemradio "Index 100 Not while comparing" [disabled]
  `);
  // What has no choice is an action, and says nothing of a state.
  await showMenu(page, 'scales', { ...scales(), items: [{ key: 'reset', label: 'Reset', line: true }] });
  await expect(menu(page)).toMatchAriaSnapshot(`
    - menu "Price scale":
      - menuitem "Reset"
  `);
  await expect(item(page, 'Reset')).not.toHaveAttribute('aria-checked');
  await expect(menu(page).locator('[role=separator]')).toHaveCount(0);
});

test('the texts of a list begin at one place, and what is on has a check mark', async ({ page }) => {
  await mountMenus(page);
  const lefts = async (...labels: string[]) =>
    new Set(
      await Promise.all(
        labels.map(async (label) => (await menu(page).getByText(label, { exact: true }).boundingBox())!.x),
      ),
    );
  const mark = async (label: string) => {
    const shapes = await item(page, label)
      .locator('path')
      .evaluateAll((all) => all.map((each) => each.getAttribute('d')!));
    return shapes.includes(CHECK) ? 'check' : '';
  };
  await openWith(page, typeButton(page));
  expect((await lefts('Candles', 'Bars', 'Line', 'Dots')).size).toBe(1);
  expect([await mark('Candles'), await mark('Line')]).toEqual(['', 'check']);
  await page.keyboard.press('Escape');
  await openWith(page, scaleButton(page));
  expect((await lefts('Logarithmic', 'Price', 'Percent', 'Index 100', 'Not while comparing')).size).toBe(1);
  expect([await mark('Logarithmic'), await mark('Price')]).toEqual(['', 'check']);
  await showMenu(page, 'scales', scales({ logarithmic: true }));
  expect([await mark('Logarithmic'), await mark('Price'), await mark('Percent')]).toEqual(['check', 'check', '']);
  // Room for marks only where there can be one.
  const [marked] = await lefts('Price');
  await showMenu(page, 'scales', { ...scales(), items: scales().items.map(({ key, label }) => ({ key, label })) });
  const [plain] = await lefts('Price');
  expect(marked! - plain!).toBeCloseTo(24, 2);
});

test('an item without an icon shows its letter', async ({ page }) => {
  await mountMenus(page);
  await openWith(page, typeButton(page));
  await expect(item(page, 'Dots').getByText('D', { exact: true })).toBeVisible();
  await expect(item(page, 'Dots')).toHaveAccessibleName('Dots Dots: error');
  // Where it is next to the others, in the column of their icons.
  const [letter] = await middle(item(page, 'Dots').getByText('D', { exact: true }));
  const [icon] = await middle(item(page, 'Candles').locator('svg'));
  expect(letter).toBe(icon);
  // The button too.
  await showMenu(page, 'types', { ...TYPES, caption: 'Dots', label: 'Chart type: Dots', icon: undefined });
  await expect(typeButton(page).getByText('D', { exact: true })).toBeVisible();
  await expect(typeButton(page)).toHaveAccessibleName('Chart type: Dots');
});

test('it opens at what is chosen: Enter twice picks what was there', async ({ page }) => {
  await mountMenus(page);
  await openWith(page, typeButton(page));
  await expect(item(page, 'Line')).toBeFocused();
  await page.keyboard.press('Enter');
  expect(await picked(page)).toEqual(['line']);
  await openWith(page, scaleButton(page));
  await expect(item(page, 'Price')).toBeFocused();
});

test('arrows go over the line, Home and End to the ends', async ({ page }) => {
  await mountMenus(page);
  await openWith(page, scaleButton(page));
  for (const [key, label] of [
    ['Home', 'Logarithmic'],
    ['ArrowDown', 'Price'],
    ['End', 'Index 100'],
    ['ArrowDown', 'Logarithmic'],
  ] as const) {
    await page.keyboard.press(key);
    await expect(item(page, label)).toBeFocused();
  }
});

test.describe('touch', () => {
  test.use({ hasTouch: true });

  test('what is off can be reached, says why and is not picked', async ({ page }) => {
    await mountMenus(page);
    await openWith(page, typeButton(page));
    await page.keyboard.press('End');
    const dots = item(page, 'Dots');
    await expect(dots).toBeFocused();
    await expect(dots).toHaveAttribute('aria-disabled', 'true');
    await expect(dots.getByText('Dots: error')).toBeVisible();
    // Playwright waits for a button that is on before it clicks one itself.
    const press = [
      () => page.keyboard.press('Enter'),
      () => page.keyboard.press('Space'),
      async () => page.mouse.click(...(await middle(dots))),
      async () => page.touchscreen.tap(...(await middle(dots))),
    ];
    for (const each of press) {
      await each();
      expect(await picked(page)).toEqual([]);
      await expect(menu(page)).toHaveCount(1);
      await expect(dots).toBeFocused();
    }
    // The same presses pick what is on.
    await page.touchscreen.tap(...(await middle(item(page, 'Bars'))));
    expect(await picked(page)).toEqual(['bars']);
  });
});

for (const light of [false, true]) {
  test(`the reason can be read, ${light ? 'light' : 'dark'}`, async ({ page }) => {
    await mountMenus(page, { light });
    await openWith(page, typeButton(page));
    const look = () =>
      item(page, 'Dots').evaluate((each) => {
        const [label, reason] = ['Dots', 'Dots: error'].map((text) =>
          [...each.querySelectorAll('span')].find((part) => part.textContent === text && !part.children.length)!,
        );
        const parse = (color: string) => color.match(/[\d.]+/g)!.map(Number);
        const on = (color: string, under: number[]) => {
          const [r, g, b, alpha = 1] = parse(color);
          return [r!, g!, b!].map((channel, i) => channel * alpha + under[i]! * (1 - alpha));
        };
        const luminance = (color: number[]) => {
          const [r, g, b] = color.map((value) =>
            value / 255 <= 0.04045 ? value / 255 / 12.92 : ((value / 255 + 0.055) / 1.055) ** 2.4,
          );
          return 0.2126 * r! + 0.7152 * g! + 0.0722 * b!;
        };
        const ground = on(
          getComputedStyle(each).backgroundColor,
          parse(getComputedStyle(each.closest('[role=menu]')!).backgroundColor),
        );
        const [dark, bright] = [luminance(ground), luminance(on(getComputedStyle(reason!).color, ground))].sort(
          (a, b) => a - b,
        );
        const opacity = (part: Element): number =>
          (part === each ? 1 : opacity(part.parentElement!)) * Number(getComputedStyle(part).opacity);
        const { fontSize, lineHeight } = getComputedStyle(reason!);
        return {
          contrast: (bright! + 0.05) / (dark! + 0.05),
          opacity: [opacity(label!), opacity(reason!)],
          size: [fontSize, lineHeight],
        };
      });
    const [rest, focused] = [await look(), await page.keyboard.press('End').then(look)];
    expect(rest).toEqual({ contrast: expect.any(Number), opacity: [0.55, 1], size: ['12px', '16px'] });
    expect(rest.contrast).toBeGreaterThanOrEqual(4.5);
    expect(focused.contrast).toBeGreaterThanOrEqual(4.5);
    // Under the label.
    const [label, reason] = await Promise.all(
      ['Dots', 'Dots: error'].map(async (text) => (await menu(page).getByText(text, { exact: true }).boundingBox())!),
    );
    expect(reason!.y).toBe(label!.y + label!.height);
  });
}

/** Keeps the element that has the focus, and says whether it is still the one. */
const keepFocused = (page: Page) => page.evaluate(() => void Object.assign(window, { kept: document.activeElement }));
const isKept = (page: Page) =>
  page.evaluate(() => (window as unknown as { kept: Element }).kept === document.activeElement);

test('other words while it is open: the focus stays', async ({ page }) => {
  await mountMenus(page);
  await openWith(page, typeButton(page));
  await keepFocused(page);
  const items = TYPES.items.map((each) => ({ ...each, label: `Typ ${each.label}` }));
  await showMenu(page, 'types', { ...TYPES, name: 'Typ wykresu', items });
  await expect(page.getByRole('menu', { name: 'Typ wykresu' })).toBeVisible();
  await expect(item(page, 'Typ Line')).toBeFocused();
  expect(await isKept(page)).toBe(true);
});

test('another mark while it is open', async ({ page }) => {
  await mountMenus(page);
  await openWith(page, typeButton(page));
  await keepFocused(page);
  await showMenu(page, 'types', WITH_BARS);
  await expect(item(page, 'Line')).toHaveAttribute('aria-checked', 'false');
  await expect(item(page, 'Bars')).toHaveAttribute('aria-checked', 'true');
  await expect(item(page, 'Line').locator('svg')).toHaveCount(1);
  await expect(item(page, 'Bars').locator('svg')).toHaveCount(2);
  await expect(item(page, 'Line')).toBeFocused();
  // What was off can be picked once nothing is against it, and the other way round.
  const items = TYPES.items.map((each) => ({ ...each, off: each.key === 'line' ? 'Line: error' : undefined }));
  await showMenu(page, 'types', { ...TYPES, items });
  await expect(item(page, 'Dots')).toHaveAccessibleName('Dots');
  await page.keyboard.press('Enter');
  expect(await picked(page)).toEqual([]);
  expect(await isKept(page)).toBe(true);
  await page.keyboard.press('End');
  await page.keyboard.press('Enter');
  expect(await picked(page)).toEqual(['acme/dots']);
});

test('other words in the middle of a press: it still picks', async ({ page }) => {
  await mountMenus(page);
  await openWith(page, typeButton(page));
  // On the icon and on the text, which are written anew.
  for (const part of [item(page, 'Candles').locator('svg'), menu(page).getByText('Candles', { exact: true })]) {
    if (!(await menu(page).count())) {
      await openWith(page, typeButton(page));
    }
    await page.mouse.move(...(await middle(part)));
    await page.mouse.down();
    await showMenu(page, 'types', WITH_BARS);
    await page.mouse.up();
  }
  expect(await picked(page)).toEqual(['candles', 'candles']);
});

test('other items while it is open: the focus follows its key, else the first', async ({ page }) => {
  await mountMenus(page);
  // The focus is never nowhere: a dialog of the page would take it.
  await page.evaluate(() => {
    const left: unknown[] = [];
    Object.assign(window, { left });
    addEventListener('focusout', ({ relatedTarget }) => left.push(relatedTarget), true);
  });
  await openWith(page, typeButton(page));
  await page.keyboard.press('ArrowUp');
  await expect(item(page, 'Bars')).toBeFocused();
  const [, bars, line] = TYPES.items;
  await showMenu(page, 'types', { ...TYPES, items: [line!, bars!] });
  await expect(menu(page).getByRole('menuitemradio')).toHaveText(['Line', 'Bars']);
  await expect(item(page, 'Bars')).toBeFocused();
  await showMenu(page, 'types', { ...TYPES, items: [line!] });
  await expect(item(page, 'Line')).toBeFocused();
  expect(await page.evaluate(() => (window as unknown as { left: unknown[] }).left.includes(null))).toBe(false);
  await page.keyboard.press('Enter');
  expect(await picked(page)).toEqual(['line']);
  // The same items in other groups.
  await openWith(page, scaleButton(page));
  await showMenu(page, 'scales', {
    ...scales(),
    items: scales().items.map((each) => ({ ...each, line: each.key === 'percent' })),
  });
  await expect(menu(page).getByRole('group').first().locator('[role^=menuitem]')).toHaveText(['Logarithmic', 'Price']);
  await expect(item(page, 'Price')).toBeFocused();
});

test('the focus is on the list itself: other items leave it there', async ({ page }) => {
  await mountMenus(page);
  await openWith(page, typeButton(page));
  const { x, y } = (await menu(page).boundingBox())!;
  await page.mouse.click(x + 20, y + 2);
  await expect(menu(page)).toBeFocused();
  await showMenu(page, 'types', { ...TYPES, items: TYPES.items.slice(1) });
  await expect(menu(page)).toBeFocused();
  await showMenu(page, 'types', { ...TYPES, items: [] });
  await page.keyboard.press('ArrowDown');
  await expect(menu(page)).toBeFocused();
});

test('a pick, Escape, Tab, the button and a press outside each close it once', async ({ page, browserName }) => {
  await mountMenus(page);
  await page.evaluate(() => {
    const seen = Object.assign(window, { closings: 0 });
    const count = (changes: MutationRecord[]) =>
      (seen.closings += changes.filter(
        ({ target }) => (target as Element).getAttribute('aria-expanded') === 'false',
      ).length);
    new MutationObserver(count).observe(document.querySelector('#types button')!, {
      attributeFilter: ['aria-expanded'],
    });
  });
  const closed = () => page.evaluate(() => (window as unknown as { closings: number }).closings);
  const button = typeButton(page);
  const ways: Record<string, [() => Promise<unknown>, Locator]> = {
    pick: [() => item(page, 'Bars').click(), button],
    escape: [() => page.keyboard.press('Escape'), button],
    // From the button on: to the next one.
    tab: [() => page.keyboard.press(browserName === 'webkit' ? 'Alt+Tab' : 'Tab'), scaleButton(page)],
    'shift and tab': [
      () => page.keyboard.press(browserName === 'webkit' ? 'Alt+Shift+Tab' : 'Shift+Tab'),
      page.getByRole('combobox'),
    ],
    button: [() => button.click(), button],
    outside: [() => page.mouse.click(500, 300), page.locator('[role=group]').first()],
  };
  let times = 0;
  for (const [way, [close, focused]] of Object.entries(ways)) {
    await button.click();
    await expect(button, way).toHaveAttribute('aria-expanded', 'true');
    await expect(item(page, 'Line')).toBeFocused();
    await close();
    await expect(menu(page), way).toHaveCount(0);
    await expect(button).toHaveAttribute('aria-expanded', 'false');
    await expect(focused, way).toBeFocused();
    expect(await closed(), way).toBe(++times);
  }
  expect(await picked(page)).toEqual(['bars']);
});

test('forced colors: mark, line and the item under the focus can be seen', async ({ page, browserName }) => {
  test.skip(browserName !== 'chromium', 'Playwright emulates it only there');
  await page.emulateMedia({ forcedColors: 'active' });
  await mountMenus(page);
  await openWith(page, scaleButton(page));
  await page.keyboard.press('Home');
  await page.evaluate(() => Promise.all(document.getAnimations().map(({ finished }) => finished)));
  const { x, y, width } = (await menu(page).boundingBox())!;
  const points = [
    [x + width / 2, y + 3],
    await middle(item(page, 'Price').locator('svg').first()),
    await middle(menu(page).getByRole('separator')),
  ];
  const png = (await page.screenshot()).toString('base64');
  const [ground, dot, line] = await page.evaluate(
    async ({ png, points }) => {
      const image = Object.assign(new Image(), { src: `data:image/png;base64,${png}` });
      await image.decode();
      const context = Object.assign(document.createElement('canvas'), {
        width: image.width,
        height: image.height,
      }).getContext('2d')!;
      context.drawImage(image, 0, 0);
      return points.map(([x, y]) => [...context.getImageData(Math.floor(x!), Math.floor(y!), 1, 1).data].join());
    },
    { png, points },
  );
  expect(dot).not.toBe(ground);
  expect(line).not.toBe(ground);
  const outline = (label: string) =>
    item(page, label).evaluate((each) => {
      const { outlineStyle, outlineColor } = getComputedStyle(each);
      return outlineStyle !== 'none' && !outlineColor.startsWith('rgba(');
    });
  expect([await outline('Logarithmic'), await outline('Price')]).toEqual([true, false]);
});

test('a CSS reset on the page changes nothing', async ({ page }) => {
  await mountMenus(page);
  // With the keyboard, so both are open.
  for (const button of [typeButton(page), scaleButton(page)]) {
    await openWith(page, button);
  }
  await expect(menu(page)).toHaveCount(2);
  await page.evaluate(() => Promise.all(document.getAnimations().map(({ finished }) => finished)));
  const styles = () =>
    // The line in an icon has no text and no box.
    page.locator('#types *:not(path), #scales *:not(path)').evaluateAll((parts) =>
      parts.map((part) => {
        const { x, y, width, height } = part.getBoundingClientRect();
        const style = getComputedStyle(part);
        return [
          part.tagName,
          x,
          y,
          width,
          height,
          ...[...style].map((name) => `${name}: ${style.getPropertyValue(name)}`),
        ];
      }),
    );
  const before = await styles();
  await page.addStyleTag({
    content: `[data-part=top-row] { color: red; text-align: right; text-transform: uppercase; letter-spacing: 3px }
      [data-part=top-row] * {
        &, &::before { box-sizing: content-box; margin: 0; padding: 0; border: 0; text-align: right; font: 30px serif }
        &:is(div, span, label) { position: static; line-height: 3; float: left; color: red; display: inline; text-transform: uppercase }
        &:is(button) { all: unset }
        &:is(button, input) { min-width: 0; height: 100%; width: 100%; appearance: none; background: red; opacity: 0.5 }
        &:focus-visible { outline: none }
      }`,
  });
  const after = await styles();
  // Two buttons, two lists, eight items, two groups and a line.
  expect(before.length).toBeGreaterThan(40);
  expect(after.map((style, i) => style.filter((value, j) => value !== before[i]![j]))).toEqual(before.map(() => []));
});

test('14 items in a chart of 200 px: the list ends inside and scrolls to the last one', async ({ page }) => {
  await mountMenus(page, { height: 200 });
  const items = Array.from({ length: 14 }, (_, i) => ({
    key: `${i}`,
    label: `Type ${i}`,
    choice: { is: 'one' as const, on: i === 13 },
  }));
  await showMenu(page, 'types', { ...TYPES, items });
  // Higher than the window, which stays where it is.
  await page.evaluate(() => (document.body.style.height = '3000px'));
  await openWith(page, typeButton(page));
  const isInside = async (inner: Locator, outer: Locator) => {
    const [a, b] = [(await inner.boundingBox())!, (await outer.boundingBox())!];
    return a.y >= b.y && a.y + a.height <= b.y + b.height;
  };
  expect(await isInside(menu(page), page.locator('body > div').first())).toBe(true);
  await expect(item(page, 'Type 13')).toBeFocused();
  expect(await isInside(item(page, 'Type 13'), menu(page))).toBe(true);
  // WebKit scrolls to what has got the focus a moment later, in a task of its own.
  await page.keyboard.press('Home');
  await expect.poll(() => isInside(item(page, 'Type 0'), menu(page))).toBe(true);
  await page.keyboard.press('End');
  await expect.poll(() => isInside(item(page, 'Type 13'), menu(page))).toBe(true);
  // The one with the focus stays in view when it moves.
  await showMenu(page, 'types', { ...TYPES, items: [...items].reverse() });
  await nextFrame(page);
  await expect(item(page, 'Type 13')).toBeFocused();
  expect(await isInside(item(page, 'Type 13'), menu(page))).toBe(true);
  expect(await page.evaluate(() => scrollY)).toBe(0);
});

test('in a frame a press on the page around it closes the list, and the focus stays where the press has put it', async ({
  page,
}) => {
  const frame = await openFrame(page);
  await frame.evaluate(() => {
    const { indicators, mount, sma } = window.harness;
    window.chart = mount({ chart: { modules: [indicators({ available: [sma] })] } });
  });
  const button = frame.getByRole('button', { name: 'Indicators' });
  const outside = page.getByLabel('Outside');
  for (let i = 0; i < 2; i++) {
    await button.click();
    await expect(frame.getByRole('menu')).toBeVisible();
    await outside.click();
    await expect(frame.getByRole('menu')).toHaveCount(0);
    await expect(outside).toBeFocused();
  }

  // Another program, as one that takes a picture of the screen: nothing was pressed, and the whole window has no focus.
  await button.click();
  await page.evaluate(() => (document.hasFocus = () => false));
  await frame.evaluate(() => new Promise((done) => (window.dispatchEvent(new Event('blur')), setTimeout(done, 50))));
  await expect(frame.getByRole('menu')).toBeVisible();
});

test('the list stays open while the trader is in another window', async ({ page }) => {
  await mountMenus(page);
  await openWith(page, typeButton(page));
  await page.evaluate(() => window.dispatchEvent(new Event('blur')));
  await expect(menu(page)).toBeVisible();
});
