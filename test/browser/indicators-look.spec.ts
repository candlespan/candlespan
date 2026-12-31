// How the menu and the settings of indicators look, and whether everybody can read and press them.
import { expect, test, type Locator, type Page } from '@playwright/test';
import { nextFrame, openList } from './chart-setup.ts';
import { button, field, form, item, menuButton, mountIndicators, setLook, type Setup } from './indicators-setup.ts';

const ALL = [{ id: 'sma' }, { id: 'ema', inputs: { length: 50 } }, { id: 'rsi' }, { id: 'macd' }];

/** The settings of MACD with a reason in them, opened with the keyboard. */
async function openForm(page: Page, polish = false): Promise<void> {
  await button(page, polish ? 'Ustawienia MACD 12 26 9' : 'Settings of MACD 12 26 9').focus();
  await page.keyboard.press('Enter');
  await field(page, polish ? 'Długość szybkiej średniej' : 'Fast length').fill('30');
}

async function openMenu(page: Page): Promise<void> {
  await menuButton(page).focus();
  await page.keyboard.press('Enter');
  await page.keyboard.press('ArrowDown');
}

test.describe('screenshots', () => {
  const looks: Record<string, Setup> = {
    'desktop-dark': { width: 800, height: 600 },
    'phone-light-polish': { width: 320, height: 480, light: true, polish: true },
  };
  for (const [look, setup] of Object.entries(looks)) {
    test.describe(look, () => {
      test.use({
        viewport: { width: setup.width! + 16, height: setup.height! + 16 },
        deviceScaleFactor: setup.light ? 2 : 1,
      });

      for (const [part, show] of [
        ['menu', openMenu],
        ['form', openForm],
      ] as const) {
        test(part, async ({ page }) => {
          await mountIndicators(page, ALL, { ...setup, bars: 300 });
          await show(page, setup.polish);
          await nextFrame(page);
          await expect(page.locator('body > div')).toHaveScreenshot(`${part}-${look}.png`, { threshold: 0.05 });
        });
      }
    });
  }
});

/** The controls in the row above the chart, and the contrast of everything in it that has a color. */
const inspect = (page: Page) =>
  page.evaluate(() => {
    const row = document.querySelector('[data-part=top-row]')!;
    const parse = (color: string) => color.match(/[\d.]+/g)!.map(Number);
    const luminance = (color: string) => {
      const [r, g, b] = parse(color).map((value) =>
        value / 255 <= 0.04045 ? value / 255 / 12.92 : ((value / 255 + 0.055) / 1.055) ** 2.4,
      );
      return 0.2126 * r! + 0.7152 * g! + 0.0722 * b!;
    };
    const contrast = (a: string, b: string) => {
      const [dark, light] = [luminance(a), luminance(b)].sort((x, y) => x - y);
      return (light! + 0.05) / (dark! + 0.05);
    };
    /** What a translucent color looks like on what is behind it. */
    const on = (color: string, under: string) => {
      const [[r, g, b, alpha = 1], channels] = [parse(color), parse(under)];
      return `rgb(${[r!, g!, b!].map((channel, i) => channel * alpha + channels[i]! * (1 - alpha))})`;
    };
    const behind = (part: Element | null): string =>
      part ? on(getComputedStyle(part).backgroundColor, behind(part.parentElement)) : 'rgb(255, 255, 255)';
    const parts = [...row.querySelectorAll('*')].filter((part) => part.getClientRects().length);
    const isControl = (part: Element) => part.matches('button, input');
    const hasText = (part: Element) =>
      part.matches('input[type=text]') ||
      [...part.childNodes].some(({ nodeType, textContent }) => nodeType === 3 && textContent!.trim());
    return {
      texts: parts.filter(hasText).map((part) => {
        const { color } = getComputedStyle(part);
        return { text: part.textContent || (part as HTMLInputElement).value, contrast: contrast(color, behind(part)) };
      }),
      icons: parts
        .filter((part) => part.matches('svg'))
        .map((part) => contrast(getComputedStyle(part).stroke, behind(part))),
      sizes: parts.filter(isControl).map((part) => {
        const { width, height } = part.getBoundingClientRect();
        return Math.min(width, height);
      }),
      ids: parts.map(({ id }) => id).filter(Boolean),
    };
  });

for (const light of [false, true]) {
  test(`axe-like checks, ${light ? 'light' : 'dark'}: names, sizes, contrast and a focus that can be seen`, async ({
    page,
    browserName,
  }) => {
    await mountIndicators(page, ALL, { light });
    await openForm(page);
    // In this order both are open: the settings are not modal.
    await openMenu(page);
    const { texts, icons, sizes, ids } = await inspect(page);
    expect(texts.map(({ text }) => text)).toEqual(
      expect.arrayContaining([
        'Indicators',
        'SMA',
        'MACD',
        'Fast length',
        '30',
        'The fast length has to be below the slow one',
        'Reset',
      ]),
    );
    expect(texts.filter(({ contrast }) => contrast < 4.5)).toEqual([]);
    // The one that is all of Close.
    expect(icons).toHaveLength(1);
    expect(Math.min(...icons)).toBeGreaterThanOrEqual(4.5);
    // The button, four items, seven fields, Reset and Close.
    expect(sizes).toHaveLength(14);
    expect(Math.min(...sizes)).toBeGreaterThanOrEqual(24);
    expect(new Set(ids).size).toBe(ids.length);

    const row = page.locator('[data-part=top-row]');
    for (const control of await row.locator('button, input, [role=menu], [role=dialog]').all()) {
      await expect(control).toHaveAccessibleName(/\S/);
    }
    await expect(item(page, 'EMA')).toHaveCSS('outline-style', 'solid');
    await expect(item(page, 'SMA')).toHaveCSS('outline-style', 'none');

    // Every field and button of the form can be reached with Tab, and shows it.
    await page.keyboard.press('Escape');
    await field(page, 'Fast length').focus();
    const reached: string[] = [];
    const names = [
      'Fast length',
      'Slow length',
      'Signal length',
      'MACD color',
      'MACD line width',
      'Signal color',
      'Signal line width',
      'Reset',
      'Close',
    ];
    for (const _ of names) {
      const [name, look, isWrong] = await page.evaluate(() => {
        const focused = document.activeElement as HTMLInputElement;
        const { outlineStyle, outlineWidth, borderTopColor } = getComputedStyle(focused);
        const name = focused.ariaLabel || focused.labels?.[0]?.textContent || focused.textContent;
        return [name, [outlineStyle, outlineWidth, borderTopColor], focused.ariaInvalid === 'true'] as const;
      });
      // Around a border that stands out, in the color of the ring, or in the one of a wrong value.
      const { ring, down } = light
        ? { ring: 'rgb(89, 73, 203)', down: 'rgb(196, 44, 63)' }
        : { ring: 'rgb(180, 161, 255)', down: 'rgb(240, 105, 122)' };
      expect([name, look]).toEqual([name, ['solid', '3px', isWrong ? down : ring]]);
      reached.push(name!);
      await page.keyboard.press(browserName === 'webkit' ? 'Alt+Tab' : 'Tab');
    }
    expect(reached).toEqual(names.map((name) => expect.stringContaining(name)));
    await expect(form(page).locator('input').first()).toHaveCSS('outline-style', 'none');
  });
}

test('forced colors, as in the high contrast of Windows: the colors of an indicator can be read, and the item under the mouse is marked', async ({
  page,
  browserName,
}) => {
  test.skip(browserName !== 'chromium', 'Playwright emulates it only there');
  await page.emulateMedia({ forcedColors: 'active' });
  await mountIndicators(page, [{ id: 'sma', inputs: { color: '#ff0000' } }]);
  await openList(page);
  await button(page, 'Settings of SMA 20').focus();
  await page.keyboard.press('Enter');
  const pixel = async (locator: Locator) => {
    const png = (await locator.screenshot({ animations: 'disabled' })).toString('base64');
    return page.evaluate(async (png) => {
      const image = Object.assign(new Image(), { src: `data:image/png;base64,${png}` });
      await image.decode();
      const context = Object.assign(document.createElement('canvas'), {
        width: image.width,
        height: image.height,
      }).getContext('2d')!;
      context.drawImage(image, 0, 0);
      return [...context.getImageData((image.width * 17) / 104, image.height / 2, 1, 1).data];
    }, png);
  };
  // The circle, whose middle is 17 of 104 px from the left.
  expect(await pixel(field(page, 'Color'))).toEqual([255, 0, 0, 255]);
  // The mark of the focus has a color of the system, because everything around the field has one.
  const focusMark = (name: string) =>
    field(page, name).evaluate((each) => {
      each.focus();
      return getComputedStyle(each).outlineColor;
    });
  await page.keyboard.press('Tab');
  expect(await focusMark('Color')).toBe(
    await page.evaluate(() => {
      const probe = document.body.appendChild(document.createElement('i'));
      probe.style.color = 'Highlight';
      return getComputedStyle(probe).color;
    }),
  );
  await page.keyboard.press('Escape');

  await menuButton(page).click();
  await item(page, 'RSI').hover();
  const outline = (name: string) =>
    item(page, name).evaluate((each) => {
      const { outlineStyle, outlineColor } = getComputedStyle(each);
      return outlineStyle !== 'none' && !outlineColor.startsWith('rgba(');
    });
  expect([await outline('RSI'), await outline('EMA')]).toEqual([true, false]);
});

test('a CSS reset on the page changes nothing', async ({ page }) => {
  await mountIndicators(page, ALL);
  await openForm(page);
  await openMenu(page);
  await page.evaluate(() => Promise.all(document.getAnimations().map(({ finished }) => finished)));
  const styles = () =>
    // The line in an icon has no text and no box.
    page.locator('[data-part=top-row] *:not(path)').evaluateAll((parts) =>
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
  // Only inside the row: on the whole page these rules also take the size of the element that holds the chart.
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
  // The button, the menu with four items, and the form with seven fields.
  expect(before.length).toBeGreaterThan(20);
  expect(after.map((style, i) => style.filter((value, j) => value !== before[i]![j]))).toEqual(before.map(() => []));
});

test('another theme while the form is open: borders, texts and the wrong field take its colors', async ({ page }) => {
  await mountIndicators(page, ALL);
  await openForm(page);
  const colors = () =>
    form(page).evaluate((each) => {
      const [first, second] = each.querySelectorAll('input');
      return [each, first!, second!].map((part) => [
        getComputedStyle(part).borderTopColor,
        getComputedStyle(part).color,
      ]);
    });
  const [text, edge, line, wrong] = [
    'rgb(241, 241, 245)',
    'rgba(255, 255, 255, 0.3)',
    'rgba(241, 241, 245, 0.22)',
    'rgb(240, 105, 122)',
  ];
  expect(await colors()).toEqual([
    [edge, text],
    [wrong, text],
    [line, text],
  ]);
  await setLook(page, { light: true });
  const [text2, edge2, line2, wrong2] = [
    'rgb(26, 27, 34)',
    'rgb(255, 255, 255)',
    'rgba(26, 27, 34, 0.22)',
    'rgb(196, 44, 63)',
  ];
  expect(await colors()).toEqual([
    [edge2, text2],
    [wrong2, text2],
    [line2, text2],
  ]);
});
