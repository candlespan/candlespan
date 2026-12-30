// The menu of the indicators with lists that arrive later: headings, the states of a list, the keys and the focus.
import { expect, test, type Page } from '@playwright/test';
import type { SourceState } from '../../src/indicators/source.ts';
import type { ModuleChart } from '../../src/module-types.ts';
import type { FakeSource } from '../helpers/fake-source.ts';
import { nextFrame, open } from './chart-setup.ts';
import { item, menuButton } from './indicators-setup.ts';
import { mountMenus, openWith, picked, scaleButton, scales, showMenu } from './menu-setup.ts';

interface Setup {
  width?: number;
  height?: number;
  light?: boolean;
  sources?: boolean; // default: true
}

/** A list with ids and names instead of studies. */
interface Named extends Partial<Pick<SourceState, 'status'>> {
  groups?: { title: string; names: string[]; unfinished?: string[] }[];
}
type Name = 'broker' | 'mine';

declare global {
  interface Window {
    sources: Record<Name, FakeSource>;
    setNames(name: Name, list: Named): void;
    speak(polish: boolean): void;
  }
}

/** A chart with the four indicators in the menu, and behind them the lists of a broker and of the trader. Both are on the way. */
async function mountLists(page: Page, { light = false, sources = true, ...size }: Setup = {}): Promise<void> {
  await open(page);
  await page.evaluate(
    ({ light, sources, size }) => {
      const { harness } = window;
      const { sma, ema, rsi, macd, pl } = harness;
      window.picked = [];
      window.sources = { broker: new harness.FakeSource('acme:'), mine: new harness.FakeSource() };
      window.setNames = (name, { groups, status = 'ready' }) => {
        const source = window.sources[name];
        const study = (name: string) => ({
          ...sma,
          description: undefined,
          id: `${source.prefix}${name}`,
          name,
          run: () => new Promise<never>(() => {}),
        });
        const note = { text: 'has an error' };
        source.set({
          status,
          ...(groups && {
            groups: groups.map(({ title, names, unfinished = [] }) => ({
              title: { text: title },
              indicators: names.map(study),
              unfinished: unfinished.map((name) => ({ id: `${source.prefix}${name}`, name, note })),
            })),
          }),
        });
      };
      const lists = {
        name: 'lists',
        attach(chart: ModuleChart) {
          const menu = harness.createMenu(chart.text, {
            pick: (id) => window.picked.push(id),
            reload: ({ prefix }) => catalog.reload(prefix),
            reset() {},
            canReset: () => false,
            doors: () => [],
            lockOf: () => undefined,
          });
          const show = () => menu.setGroups(catalog.groups);
          const catalog = new harness.Catalog(show, chart.reportError);
          catalog.set([sma, ema, rsi, macd, ...(sources ? Object.values(window.sources) : [])]);
          show();
          chart.addElement('top', menu.element);
          chart.watch(() => menu.showTexts());
          return () => catalog.destroy();
        },
      };
      const modules = (polish: boolean) => [
        harness.theme(light ? harness.light : harness.dark),
        harness.language(polish ? { ...pl, texts: { ...pl.texts, 'My list': 'Moja lista' } } : { locale: 'en-US' }),
        lists,
      ];
      window.chart = harness.mount({ ...size, bare: true, chart: { timezone: 'Etc/UTC', modules: modules(false) } });
      window.speak = (polish) => window.chart.chart.update({ modules: modules(polish) });
    },
    { light, sources, size },
  );
  await expect(page.locator('[data-part=legend]')).toContainText(/C(lose)?\s\d/);
  await nextFrame(page);
}

const setNames = (page: Page, name: Name, list: Named) =>
  page.evaluate(({ name, list }) => window.setNames(name, list), { name, list });
const menu = (page: Page) => page.getByRole('menu');

const BROKER: Named = { groups: [{ title: 'From ACME Broker', names: ['Opening range'] }] };
const MINE: Named = { groups: [{ title: 'My list', names: ['Average price of the day', 'Swings', 'Trend'] }] };

async function mountBoth(page: Page, setup?: Setup): Promise<void> {
  await mountLists(page, setup);
  await setNames(page, 'broker', BROKER);
  await setNames(page, 'mine', MINE);
}

test('without a source: a heading for each group of the indicators', async ({ page }) => {
  await mountLists(page, { sources: false });
  await menuButton(page).click();
  await expect(menu(page)).toMatchAriaSnapshot(`
    - menu "Indicators":
      - /children: equal
      - group "Averages":
        - text: Averages
        - menuitem "SMA Simple moving average"
        - menuitem "EMA Exponential moving average"
      - separator
      - group "Momentum":
        - text: Momentum
        - menuitem "RSI Relative strength index"
        - menuitem "MACD Moving average convergence divergence"
  `);
  const parts = await menu(page).evaluate((list) => {
    const { x, y } = document.querySelector('[data-part=top-row] button')!.getBoundingClientRect();
    return [list, ...list.children].map((part) => {
      const rect = part.getBoundingClientRect();
      return [rect.x - x, rect.y - y, rect.width, rect.height];
    });
  });
  // Two groups with 26 for the heading and 48 for each item, and the line between them.
  expect(parts).toEqual([
    [0, 43, 280, 265],
    [6, 49, 268, 122],
    [10, 175, 260, 1],
    [6, 180, 268, 122],
  ]);
});

test('two groups: headings, keys pass them, letters and End work, the aria snapshot has the groups by name', async ({
  page,
}) => {
  await mountBoth(page);
  await menuButton(page).focus();
  await page.keyboard.press('Enter');
  await expect(menu(page)).toMatchAriaSnapshot(`
    - menu "Indicators":
      - /children: equal
      - group "Averages":
        - text: Averages
        - menuitem "SMA Simple moving average"
        - menuitem "EMA Exponential moving average"
      - separator
      - group "Momentum":
        - text: Momentum
        - menuitem "RSI Relative strength index"
        - menuitem "MACD Moving average convergence divergence"
      - separator
      - group "From ACME Broker":
        - text: From ACME Broker
        - menuitem "Opening range"
      - separator
      - group "My list":
        - text: My list
        - menuitem "Average price of the day"
        - menuitem "Swings"
        - menuitem "Trend"
  `);
  const steps = [
    ['End', 'Trend'],
    ['ArrowDown', 'SMA'],
    ['ArrowUp', 'Trend'],
    ['ArrowUp', 'Swings'],
    ['ArrowUp', 'Average price of the day'],
    ['ArrowUp', 'Opening range'],
    ['ArrowUp', 'MACD'],
    ['ArrowDown', 'Opening range'],
    ['ArrowDown', 'Average price of the day'],
    // In a circle, whatever group it is in. What nothing begins with goes nowhere.
    ['s', 'Swings'],
    ['s', 'SMA'],
    ['S', 'Swings'],
    ['z', 'Swings'],
    ['t', 'Trend'],
    ['Control+m', 'Trend'],
    ['Alt+m', 'Trend'],
    ['m', 'MACD'],
    ['Home', 'SMA'],
  ] as const;
  for (const [key, name] of steps) {
    await page.keyboard.press(key);
    await expect(item(page, name), key).toBeFocused();
  }
  // A press on a heading is one next to the items.
  await page.mouse.click(...(await middleOf(page, 'My list')));
  await expect(menu(page)).toBeFocused();
  await page.keyboard.press('o');
  await page.keyboard.press('Enter');
  expect(await picked(page)).toEqual(['acme:Opening range']);
});

async function middleOf(page: Page, text: string): Promise<[number, number]> {
  const { x, y, width, height } = (await menu(page).getByText(text, { exact: true }).boundingBox())!;
  return [x + width / 2, y + height / 2];
}

test('a heading begins a group, with a line above it only if it asks for one', async ({ page }) => {
  await mountMenus(page);
  await openWith(page, scaleButton(page));
  const show = (...headings: (string | undefined)[]) =>
    showMenu(page, 'scales', {
      ...scales(),
      items: ['A', 'B', 'C'].map((label, i) => ({ key: label, label, heading: headings[i], line: i === 2 })),
    });
  await show();
  await expect(menu(page).getByRole('group')).toHaveCount(2);
  // The same items as before, now with headings.
  await show('One', 'Two', 'Three');
  await expect(menu(page)).toMatchAriaSnapshot(`
    - menu "Price scale":
      - /children: equal
      - group "One":
        - text: One
        - menuitem "A"
      - group "Two":
        - text: Two
        - menuitem "B"
      - separator
      - group "Three":
        - text: Three
        - menuitem "C"
  `);
});

test('a group with nothing but unfinished ones has no heading', async ({ page }) => {
  await mountLists(page);
  await setNames(page, 'broker', { groups: [] });
  await setNames(page, 'mine', { groups: [{ title: 'My list', names: [], unfinished: ['Trend'] }] });
  await menuButton(page).click();
  await expect(menu(page)).toHaveText(/^AveragesSMA.*MACDMoving average convergence divergence$/);
  await expect(menu(page).locator('[role=group]')).toHaveCount(2);
});

test('the list arrives while the menu is open: the focus stays on RSI', async ({ page }) => {
  await mountLists(page);
  await setNames(page, 'broker', BROKER);
  await menuButton(page).click();
  // It can be reached, says all of it at once and cannot be picked.
  await expect(menu(page).getByRole('group').last()).toMatchAriaSnapshot(`
    - group:
      - /children: equal
      - menuitem "Loading" [disabled]
  `);
  await page.keyboard.press('End');
  await expect(item(page, 'Loading')).toBeFocused();
  await page.keyboard.press('Enter');
  await expect(menu(page)).toHaveCount(1);
  await page.keyboard.press('r');
  await setNames(page, 'mine', MINE);
  await expect(menu(page).getByRole('menuitem')).toHaveText([
    /^SMA/,
    /^EMA/,
    /^RSI/,
    /^MACD/,
    'Opening range',
    'Average price of the day',
    'Swings',
    'Trend',
  ]);
  await expect(item(page, 'RSI')).toBeFocused();
  // Another language is no other list.
  await page.evaluate(() => {
    Object.assign(window, { kept: document.activeElement });
    window.speak(true);
  });
  await expect(menu(page).getByRole('group', { name: 'Moja lista' })).toBeVisible();
  expect(await page.evaluate(() => (window as unknown as { kept: Element }).kept === document.activeElement)).toBe(
    true,
  );
  expect(await picked(page)).toEqual([]);
});

test.describe('touch', () => {
  test.use({ hasTouch: true });

  test('"Not loaded. Try again" by mouse, finger and Enter: reload once', async ({ page }) => {
    await mountLists(page);
    await setNames(page, 'broker', { status: 'failed' });
    await setNames(page, 'mine', { status: 'failed' });
    const reloads = () => page.evaluate(() => [window.sources.broker.reloads, window.sources.mine.reloads]);
    const again = item(page, 'Not loaded. Try again');
    const presses = [
      () => again.last().click(),
      () => again.last().tap(),
      async () => {
        await again.last().focus();
        await page.keyboard.press('Enter');
      },
    ];
    for (const [i, press] of presses.entries()) {
      await menuButton(page).click();
      await expect(again).toHaveCount(2);
      await press();
      await expect(menu(page)).toHaveCount(0);
      await expect(menuButton(page)).toBeFocused();
      expect(await reloads()).toEqual([0, i + 1]);
    }
    expect(await picked(page)).toEqual([]);
    await page.evaluate(() => window.speak(true));
    await setNames(page, 'broker', { status: 'loading' });
    await menuButton(page).click();
    await expect(menu(page).getByRole('menuitem')).toHaveText([
      /^SMA/,
      /^EMA/,
      /^RSI/,
      /^MACD/,
      'Ładowanie',
      'Nie wczytano. Spróbuj ponownie',
    ]);
  });
});

test.describe('390 px, both themes, forced colors', () => {
  test.use({ viewport: { width: 406, height: 496 } });

  for (const light of [false, true]) {
    const look = light ? 'light' : 'dark';
    test(look, async ({ page }) => {
      await mountBoth(page, { width: 390, height: 480, light });
      await menuButton(page).focus();
      await page.keyboard.press('Enter');
      await page.keyboard.press('ArrowDown');
      await expect(page.locator('body > div')).toHaveScreenshot(`menu-headings-${look}.png`, { threshold: 0.05 });
    });
  }

  test('forced colors: the headings can be read', async ({ page, browserName }) => {
    test.skip(browserName !== 'chromium', 'Playwright emulates it only there');
    await page.emulateMedia({ forcedColors: 'active' });
    await mountBoth(page, { width: 390, height: 480 });
    await menuButton(page).click();
    const [heading, label, ground] = await menu(page).evaluate((list) => {
      const [group] = [...list.querySelectorAll('[role=group]')].slice(-1);
      return [
        getComputedStyle(group!.firstElementChild!).color,
        getComputedStyle(group!.lastElementChild!).color,
        getComputedStyle(list).backgroundColor,
      ];
    });
    expect(heading).toBe(label);
    expect(heading).not.toBe(ground);
  });
});
