// The buttons above the chart that open a list, in a wide and in a narrow row.
import { expect, test, type Page } from '@playwright/test';
import { nextFrame } from './chart-setup.ts';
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
import { errors } from './modules-setup.ts';

/** The form follows one frame after the width, and an open list one after that. */
async function resize(page: Page, width: number): Promise<void> {
  await page.evaluate((width) => (window.chart.box.style.width = `${width}px`), width);
  await nextFrame(page);
  await nextFrame(page);
}

const caption = (page: Page) => typeButton(page).getByText('Line', { exact: true });
const size = async (button: ReturnType<typeof typeButton>) => {
  const { width, height } = (await button.boundingBox())!;
  // Firefox counts in 60ths of a pixel.
  return [Math.round(width), Math.round(height)];
};

test('480 px: the text, 479 px: only the icon, and the name stays', async ({ page }) => {
  await mountMenus(page, { width: 480 });
  const button = page.getByRole('button', { name: 'Chart type: Line', exact: true });
  const isWide = async () => {
    await expect(caption(page)).toBeVisible();
    await expect(button).toHaveAttribute('title', 'Chart type: Line');
    for (const each of [button, scaleButton(page)]) {
      await expect(each.locator('svg').filter({ visible: true })).toHaveCount(2);
    }
  };
  const isNarrow = async () => {
    await expect(caption(page)).toBeHidden();
    await expect(button).toHaveAttribute('title', 'Chart type: Line');
    await expect(button.locator('svg').filter({ visible: true })).toHaveCount(1);
    expect(await size(button)).toEqual([36, 36]);
  };
  await isWide();
  await resize(page, 479);
  await isNarrow();
  await resize(page, 480);
  await isWide();
  await mountMenus(page, { width: 479 });
  await isNarrow();
});

test('the first picture has the right form', async ({ page }) => {
  await mountMenus(page);
  const seen = await page.evaluate(async () => {
    const { harness } = window;
    const visible = [390, 800].map((width) => {
      const { element } = harness.menuButton(
        { width: 190, phone: true, pick() {} },
        { name: 'Type', caption: 'Line', items: [] },
      );
      harness.mount({ width, chart: { modules: [harness.study('menu', { element })] } });
      return () => element.innerText.includes('Line');
    });
    // Before anything is drawn.
    await new Promise(requestAnimationFrame);
    return visible.map((each) => each());
  });
  expect(seen).toEqual([false, true]);
});

test.describe('touch', () => {
  test.use({ hasTouch: true });

  for (const polish of [false, true]) {
    test(`390 px and a finger, ${polish ? 'Polish' : 'English'}: one row`, async ({ page }) => {
      await page.setViewportSize({ width: 406, height: 700 });
      await mountMenus(page, { width: 390, polish });
      expect((await page.locator('[data-part=top-row]').boundingBox())!.height).toBe(56);
      expect(await size(typeButton(page))).toEqual([36, 36]);
      // What this one says is a state, so it keeps its word and has no letter, no icon and no arrow.
      const scale = page.getByRole('button', { name: polish ? 'Skala cen: Cena' : 'Price scale: Price', exact: true });
      await expect(scale).toHaveText(polish ? 'Cena' : 'Price');
      await expect(scale).toHaveAttribute('title', polish ? 'Skala cen: Cena' : 'Price scale: Price');
      await expect(scale.locator('svg')).toHaveCount(0);
      const [width, height] = await size(scale);
      expect(width).toBeGreaterThanOrEqual(36);
      expect(height).toBe(36);
      const indicators = page.getByRole('button', { name: polish ? 'Wskaźniki' : 'Indicators', exact: true });
      await expect(indicators.locator('svg')).toBeVisible();
      const box = (await page.locator('body > div').first().boundingBox())!;
      for (const button of [typeButton(page), scaleButton(page)]) {
        await button.tap();
        const heights = await menu(page)
          .locator('[role^=menuitem]')
          .evaluateAll((all) => all.map((each) => each.getBoundingClientRect().height));
        // The last one has a reason under its label.
        expect(heights).toEqual([44, 44, 44, 48]);
        const list = (await menu(page).boundingBox())!;
        expect(list.x).toBeGreaterThanOrEqual(box.x);
        expect(list.x + list.width).toBeLessThanOrEqual(box.x + box.width);
        await button.tap();
      }
      // One sign is still wide enough for a finger.
      await showMenu(page, 'scales', { ...scales(), caption: '%' });
      expect(await size(scaleButton(page))).toEqual([36, 36]);
      // Those of the indicators have a description under the name.
      await indicators.tap();
      expect((await page.getByRole('menuitem').first().boundingBox())!.height).toBe(48);
      expect(
        await page.evaluate(() => document.documentElement.scrollWidth <= document.documentElement.clientWidth),
      ).toBe(true);
    });
  }
});

test('a chart that was hidden finds its form when it is shown', async ({ page }) => {
  await mountMenus(page, { width: 390 });
  const show = async (display: string) => {
    await page.evaluate((display) => (window.chart.box.style.display = display), display);
    await nextFrame(page);
  };
  await show('none');
  await resize(page, 800);
  await show('');
  await expect(caption(page)).toBeVisible();
  await show('none');
  await resize(page, 390);
  await show('');
  await expect(caption(page)).toBeHidden();
});

test('the row gets narrow while the list is open', async ({ page }) => {
  await mountMenus(page, { width: 600 });
  for (const [button, label] of [
    [typeButton(page), 'Bars'],
    [scaleButton(page), 'Percent'],
  ] as const) {
    await resize(page, 600);
    await openWith(page, button);
    await page.keyboard.press(label === 'Bars' ? 'ArrowUp' : 'ArrowDown');
    await resize(page, 390);
    await expect(menu(page)).toHaveCount(1);
    await expect(item(page, label)).toBeFocused();
    const [list, opener, box] = await Promise.all(
      [menu(page), button, page.locator('body > div').first()].map(async (part) => (await part.boundingBox())!),
    );
    expect(list!.x + list!.width).toBeLessThanOrEqual(box!.x + box!.width - 8);
    // At the button, or as far to the right as it fits.
    expect(list!.x).toBeCloseTo(Math.min(opener!.x, box!.x + box!.width - 8 - list!.width), 0);
    await page.keyboard.press('Escape');
    await expect(button).toBeFocused();
  }
});

test('a button in front of it gets narrow later: the list is at its button', async ({ page }) => {
  await mountMenus(page, { width: 600 });
  // The module of the first button came later than that of the second one, as it does when it is loaded later.
  await page.evaluate(() => {
    const { chart, harness } = window;
    const buttons = ['Second', 'First'].map((caption) => {
      const items = [{ key: 'a', label: 'A' }];
      return harness.menuButton(
        { width: 60, phone: true, pick() {} },
        { name: caption, caption: `${caption} with a long text`, items },
      );
    });
    const [second, first] = buttons.map(({ element }) => element);
    chart.chart.update({
      modules: [harness.study('first', { element: first! }), harness.study('second', { element: second! })],
    });
  });
  const button = page.getByRole('button', { name: 'Second' });
  await openWith(page, button);
  await resize(page, 390);
  expect((await button.boundingBox())!.width).toBe(36);
  expect((await menu(page).boundingBox())!.x).toBe((await button.boundingBox())!.x);
});

test('a longer caption while the list is open: the list is at its button', async ({ page }) => {
  await mountMenus(page, { width: 490 });
  await openWith(page, scaleButton(page));
  const before = (await scaleButton(page).boundingBox())!;
  await showMenu(page, 'scales', { ...scales(), caption: 'Price of something with a long name' });
  await nextFrame(page);
  const button = (await scaleButton(page).boundingBox())!;
  // Into the next line.
  expect(button.y).toBeGreaterThan(before.y);
  expect((await menu(page).boundingBox())!.x).toBe(button.x);
});

test('another choice while the chart is hidden: the open list stays at its button', async ({ page }) => {
  await mountMenus(page);
  await openWith(page, scaleButton(page));
  const before = (await menu(page).boundingBox())!;
  const show = async (display: string) => {
    await page.evaluate((display) => (window.chart.box.style.display = display), display);
    await nextFrame(page);
  };
  await show('none');
  await showMenu(page, 'scales', scales({ logarithmic: true }));
  await nextFrame(page);
  await show('');
  await nextFrame(page);
  await expect(item(page, 'Logarithmic')).toHaveAttribute('aria-checked', 'true');
  expect((await menu(page).boundingBox())!.x).toBe(before.x);
});

test('no error reaches the page', async ({ page }) => {
  // In the wide form there is no room for all of them in one line.
  await mountMenus(page, { width: 490, extra: 200 });
  const seen = await page.evaluate(async () => {
    const failures: string[] = [];
    addEventListener('error', ({ message }) => failures.push(message));
    const { box } = window.chart;
    const row = box.querySelector('[data-part=top-row]')!;
    const heights = new Set<number>();
    // To the other side of 480 px and back, in steps of all sizes.
    for (let i = 0; i < 20; i++) {
      box.style.width = `${i % 2 ? 470 + i / 2 : 490 - i / 2}px`;
      for (let frame = 0; frame < 3; frame++) {
        await new Promise(requestAnimationFrame);
      }
      heights.add(row.getBoundingClientRect().height);
    }
    return { failures, heights: heights.size };
  });
  // So the chart got another height each time.
  expect(seen).toEqual({ failures: [], heights: 2 });
  expect(await errors(page)).toEqual([]);
});

test('another caption changes button and name', async ({ page }) => {
  await mountMenus(page);
  await showMenu(page, 'types', WITH_BARS);
  const button = page.getByRole('button', { name: 'Chart type: Bars', exact: true });
  await expect(button).toHaveText('Bars');
  await expect(button).toHaveAttribute('title', 'Chart type: Bars');
  await expect(button.locator('path').first()).toHaveAttribute('d', WITH_BARS.icon!);
  // Without a name of its own the caption is it, also where nobody sees it.
  await resize(page, 390);
  await showMenu(page, 'types', { ...TYPES, caption: 'Area', label: undefined });
  await expect(page.getByRole('button', { name: 'Area', exact: true })).toBeVisible();
  // Nor does the old name stay on a button that always shows its caption.
  const names = await page.evaluate(() => {
    const { element, show } = window.harness.menuButton(
      { width: 190, phone: false, pick() {} },
      { name: 'Type', caption: 'Line', label: 'Type: Line', items: [] },
    );
    const read = () => ['title', 'aria-label'].map((name) => element.firstElementChild!.getAttribute(name));
    const before = read();
    show({ name: 'Type', caption: 'Bars', items: [] });
    return [before, read()];
  });
  expect(names).toEqual([
    ['Type: Line', 'Type: Line'],
    [null, null],
  ]);
});

test('close, destroy and a chart that is gone leave no listener and no observer', async ({ page }) => {
  const failures: string[] = [];
  page.on('pageerror', ({ message }) => failures.push(message));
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
  await mountMenus(page);
  const before = await held();
  await openWith(page, typeButton(page));
  expect(await held()).toBe(before + 1);
  await page.evaluate(() => window.menus.types.close());
  await expect(menu(page)).toHaveCount(0);
  await expect(typeButton(page)).toBeFocused();
  expect(await held()).toBe(before);

  // Each of the two has an observer, and the open one a listener. The button of the indicators has none.
  await openWith(page, typeButton(page));
  await page.evaluate(() => window.menus.types.destroy());
  expect(await held()).toBe(before - 1);
  await page.evaluate(() => window.menus.scales.destroy());
  expect(await held()).toBe(before - 2);

  for (const end of ['update', 'destroy', 'focus'] as const) {
    await mountMenus(page);
    expect(await held()).toBe(before);
    if (end !== 'focus') {
      await openWith(page, scaleButton(page));
    }
    await page.evaluate((end) => {
      const { chart, box } = window.chart;
      if (end === 'update') {
        chart.update({ modules: [] });
      }
      if (end === 'destroy') {
        chart.destroy();
      }
      // A page that does it as soon as a list has the focus.
      if (end === 'focus') {
        box.addEventListener(
          'focusin',
          ({ target }) => (target as Element).closest('[role=menu]') && chart.update({ modules: [] }),
        );
      }
    }, end);
    if (end === 'focus') {
      await openWith(page, scaleButton(page));
    }
    await expect(menu(page)).toHaveCount(0);
    await page.mouse.click(300, 300);
    await nextFrame(page);
    // And that of the width around the chart. Once it is destroyed, also the observer of the chart.
    expect(await held()).toBe(before - (end === 'destroy' ? 4 : 3));
    expect(await errors(page)).toEqual([]);
  }
  expect(await picked(page)).toEqual([]);
  expect(failures).toEqual([]);
});
