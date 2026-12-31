// An open list while the page or another press does something with it: the newest content counts, and it closes once.
import { expect, test, type Locator, type Page } from '@playwright/test';
import type { MenuButtonContent } from '../../src/controls/menu-button.ts';
import { nextFrame, open, openList } from './chart-setup.ts';
import { item, menu, mountMenus, openWith, picked, showMenu, typeButton, TYPES, WITH_BARS } from './menu-setup.ts';

const [candles, bars, line, dots] = TYPES.items;

/** A page that shows this once it hears that an item, or the list itself, has the focus. */
const showOnFocus = (page: Page, role: 'menu' | 'menuitemradio', content: MenuButtonContent) =>
  page.evaluate(
    ({ role, content }) => {
      const show = ({ target }: Event) => {
        if ((target as Element).getAttribute('role') !== role) {
          return;
        }
        removeEventListener('focusin', show);
        window.showMenu('types', content);
      };
      addEventListener('focusin', show);
    },
    { role, content },
  );

test.describe('touch', () => {
  test.use({ hasTouch: true });

  test('the order changes under a finger: only what it was laid on is picked', async ({ page, browserName }) => {
    test.skip(browserName !== 'chromium', 'only there Playwright has real touches');
    await mountMenus(page);
    await openWith(page, typeButton(page));
    const { x, y, width, height } = (await item(page, 'Candles').boundingBox())!;
    /** The list gets this order after the finger is down and before it is lifted. */
    const tap = async (items: MenuButtonContent['items']) => {
      await page.evaluate(
        (content) => addEventListener('pointerdown', () => window.showMenu('types', content), { once: true }),
        { ...TYPES, items },
      );
      await page.touchscreen.tap(x + width / 2, y + height / 2);
      await nextFrame(page);
    };
    await tap([bars!, candles!, line!, dots!]);
    await expect(menu(page).getByRole('menuitemradio').first()).toHaveText('Bars');
    expect(await picked(page)).toEqual([]);
    await tap([bars!, line!, candles!, dots!]);
    expect(await picked(page)).toEqual(['bars']);
  });

  for (const type of ['pointerdown', 'pointerup'] as const) {
    test(`a tap on the chart opens a list under the finger at its ${type}: only the next tap picks`, async ({
      page,
      browserName,
    }) => {
      test.skip(browserName !== 'chromium', 'only there Playwright has real touches');
      await mountMenus(page);
      await page.evaluate((type) => {
        const show = () => {
          const style = { left: '200px', top: '200px', width: '200px', zIndex: '9' };
          const on = { pick: (key: string) => window.picked.push(key), close() {} };
          window.harness.openMenu(document.body, style, { name: 'Test', items: [{ key: 'a', label: 'A' }] }, on);
        };
        addEventListener(type, show, { once: true });
      }, type);
      await page.touchscreen.tap(300, 220);
      await nextFrame(page);
      await expect(menu(page)).toHaveCount(1);
      expect(await picked(page)).toEqual([]);
      await page.touchscreen.tap(300, 220);
      await expect(menu(page)).toHaveCount(0);
      expect(await picked(page)).toEqual(['a']);
    });
  }
});

const press = (part: Locator) =>
  part.evaluate((each) => {
    const { x, y } = each.getBoundingClientRect();
    each.dispatchEvent(new PointerEvent('pointerdown', { bubbles: true, clientX: x + 5, clientY: y + 5 }));
  });

/** As some screen readers do it: like a mouse, but without a press before it. */
const click = (part: Locator) =>
  part.evaluate((each) => void each.dispatchEvent(new MouseEvent('click', { bubbles: true, detail: 1 })));

test('a press that began next to the items picks none', async ({ page }) => {
  await mountMenus(page);
  await openWith(page, typeButton(page));
  await press(menu(page));
  await click(item(page, 'Candles'));
  await expect(menu(page)).toHaveCount(1);
  expect(await picked(page)).toEqual([]);
});

test('a key and a screen reader pick, whatever a press has left behind', async ({ page }) => {
  await mountMenus(page);
  await openWith(page, typeButton(page));
  // On what is off, so the list stays open.
  await press(item(page, 'Dots'));
  await click(item(page, 'Dots'));
  await click(item(page, 'Candles'));
  expect(await picked(page)).toEqual(['candles']);
  // A finger that has scrolled the list: no click follows.
  await openWith(page, typeButton(page));
  await press(item(page, 'Candles'));
  await page.keyboard.press('Home');
  await page.keyboard.press('ArrowDown');
  await page.keyboard.press('Enter');
  expect(await picked(page)).toEqual(['candles', 'bars']);
});

test('the page shows something else as soon as the list has the focus: button and list say the same', async ({
  page,
}) => {
  await mountMenus(page);
  await showOnFocus(page, 'menuitemradio', WITH_BARS);
  await openWith(page, typeButton(page));
  await expect(typeButton(page)).toHaveText('Bars');
  await expect(item(page, 'Bars')).toHaveAttribute('aria-checked', 'true');
  await expect(item(page, 'Line')).toHaveAttribute('aria-checked', 'false');
  await expect(item(page, 'Line')).toBeFocused();
});

test('the page changes a long list as soon as it has the focus: the item with the focus is in view', async ({
  page,
}) => {
  await mountMenus(page, { height: 200 });
  const items = Array.from({ length: 14 }, (_, i) => ({
    key: `${i}`,
    label: `Type ${i}`,
    choice: { is: 'one' as const, on: i === 13 },
  }));
  await showMenu(page, 'types', { ...TYPES, items });
  await showOnFocus(page, 'menuitemradio', { ...TYPES, items: [...items.slice(0, 12), items[13]!, items[12]!] });
  await openWith(page, typeButton(page));
  await expect(menu(page).getByRole('menuitemradio').last()).toHaveText('Type 12');
  await expect(item(page, 'Type 13')).toBeFocused();
  const [inner, outer] = [(await item(page, 'Type 13').boundingBox())!, (await menu(page).boundingBox())!];
  expect(inner.y).toBeGreaterThanOrEqual(outer.y);
  expect(inner.y + inner.height).toBeLessThanOrEqual(outer.y + outer.height);
});

test('the page closes the list as soon as it has the focus', async ({ page }) => {
  await mountMenus(page);
  await page.evaluate(() =>
    addEventListener(
      'focusin',
      ({ target }) => (target as Element).closest('[role=menu]') && window.menus.types.close(),
    ),
  );
  await openWith(page, typeButton(page));
  await expect(menu(page)).toHaveCount(0);
  await expect(typeButton(page)).toHaveAttribute('aria-expanded', 'false');
  await expect(typeButton(page)).toBeFocused();
});

for (const [what, items] of [
  ['the same items', WITH_BARS.items.slice(1, 3).reverse()],
  ['other items', [dots!, WITH_BARS.items[1]!]],
] as const) {
  test(`the page shows ${what} while the list gets new ones: the newest are there`, async ({ page }) => {
    const failures: string[] = [];
    page.on('pageerror', ({ message }) => failures.push(message));
    await mountMenus(page);
    await openWith(page, typeButton(page));
    await page.keyboard.press('ArrowUp');
    await showOnFocus(page, 'menu', { ...WITH_BARS, items });
    await showMenu(page, 'types', { ...TYPES, items: [line!, bars!] });
    await expect(typeButton(page)).toHaveText('Bars');
    const shown = await menu(page)
      .getByRole('menuitemradio')
      .evaluateAll((all) => all.map((each) => each.getAttribute('aria-checked')));
    expect(shown).toEqual(['false', 'true']);
    await expect(item(page, items[0]!.label)).toHaveCount(1);
    // As with any other items: its key had the focus.
    await expect(item(page, 'Bars')).toBeFocused();
    expect(failures).toEqual([]);
  });
}

test('it is closed again while it closes: its owner hears of it once', async ({ page }) => {
  await open(page);
  const heard = await page.evaluate(async () => {
    const heard: boolean[] = [];
    const menu = window.harness.openMenu(
      document.body,
      {},
      { name: 'Test', items: [{ key: 'a', label: 'A' }] },
      {
        pick() {},
        close(hadFocus) {
          heard.push(hadFocus);
          if (heard.length < 3) {
            menu.close();
          }
        },
      },
    );
    await new Promise(requestAnimationFrame);
    menu.close();
    menu.close();
    return heard;
  });
  expect(heard).toEqual([true]);
});

test('it gets other items in the task that opens it: it opens at what is chosen in them', async ({ page }) => {
  await open(page);
  await page.evaluate(() => {
    const one = (key: string, on = false) => ({ key, label: key, choice: { is: 'one' as const, on } });
    const { setContent } = window.harness.openMenu(
      document.body,
      {},
      { name: 'Test', items: [one('a', true)] },
      { pick() {}, close() {} },
    );
    setContent({ name: 'Test', items: [one('b'), one('c', true), one('a')] });
  });
  await expect(item(page, 'c')).toBeFocused();
});

test('a press outside that moves no focus, as when a finger begins to scroll: the button does not take it', async ({
  page,
}) => {
  await mountMenus(page);
  await openWith(page, typeButton(page));
  await page.evaluate(() => dispatchEvent(new PointerEvent('pointerdown', { clientX: 500, clientY: 300 })));
  await expect(menu(page)).toHaveCount(0);
  await expect(typeButton(page)).not.toBeFocused();
});

test('the page takes the chart away without destroy: the next press closes the list and is no error', async ({
  page,
}) => {
  const failures: string[] = [];
  page.on('pageerror', ({ message }) => failures.push(message));
  await mountMenus(page);
  await openWith(page, typeButton(page));
  await page.evaluate(() => window.chart.box.remove());
  await page.mouse.click(300, 300);
  await nextFrame(page);
  expect(await page.evaluate(() => window.menus.types.element.querySelectorAll('[role=menu]').length)).toBe(0);
  expect(failures).toEqual([]);
});

test('the list lies over the settings of an indicator', async ({ page }) => {
  await mountMenus(page, { width: 660 });
  await page.getByRole('button', { name: 'Indicators', exact: true }).click();
  await page.getByRole('menuitem').first().click();
  await openList(page);
  await page.getByRole('button', { name: /^Settings of/ }).focus();
  await page.keyboard.press('Enter');
  const settings = (await page.getByRole('dialog').boundingBox())!;
  await openWith(page, typeButton(page));
  await expect(page.getByRole('dialog')).toBeVisible();
  const list = (await menu(page).boundingBox())!;
  const [left, right] = [Math.max(settings.x, list.x), Math.min(settings.x + settings.width, list.x + list.width)];
  expect(right - left).toBeGreaterThan(20);
  const onTop = await menu(page).evaluate(
    (each, x) => {
      const { top, height } = each.getBoundingClientRect();
      return each.contains(document.elementFromPoint(x, top + height / 2));
    },
    (left + right) / 2,
  );
  expect(onTop).toBe(true);
});
