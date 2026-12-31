// intervalMenu() on a chart: the list with its stars, and the favorites beside it.
import { expect, test, type Page } from '@playwright/test';
import type { SettingsApi } from '../../src/menus/chart-settings.ts';
import type { IntervalMenuApi, IntervalMenuOptions, IntervalSettings } from '../../src/menus/interval-menu.ts';
import type { Interval } from '../../src/types.ts';
import { nextFrame, open } from './chart-setup.ts';
import { giveFinger } from './finger-setup.ts';
import { isInside } from './indicators-setup.ts';
import { countObservers, item, menu, observers, openWith } from './menu-setup.ts';
import { errors } from './modules-setup.ts';

declare global {
  interface Window {
    intervals: IntervalMenuApi;
  }
}

interface Setup {
  width?: number;
  polish?: boolean;
  fixed?: string[];
  options?: Omit<IntervalMenuOptions, 'place'>;
}

/** A chart in window.chart with the symbol MANY. DAYS has two intervals, both longer than any of MANY but one. */
async function mountIntervals(page: Page, { width = 800, polish = false, fixed, options }: Setup = {}): Promise<void> {
  await open(page);
  await page.evaluate(
    ({ width, polish, fixed, options }) => {
      const { harness } = window;
      const datafeed = harness.manySymbols();
      const many: Interval[] = ['1W', '1h', '2h', '4h', '1m', '5m', '15m', '1D', '30s'];
      datafeed.resolveSymbol = async (symbol) => ({
        ...datafeed.info,
        id: symbol,
        name: symbol,
        intervals: symbol === 'DAYS' ? ['1D', '1W'] : many,
      });
      const modules = [harness.language(polish ? harness.pl : { locale: 'en-US' }), harness.intervalMenu(options)];
      const { chart } = (window.chart = harness.mount({
        width,
        bare: true,
        chart: { symbol: 'MANY', interval: '1h', datafeed, modules, fixed },
      }));
      window.intervals = (chart.modules as unknown as { intervalMenu: IntervalMenuApi }).intervalMenu;
    },
    { width, polish, fixed, options },
  );
  await expect.poll(() => page.evaluate(() => window.chart.chart.state.status)).toBe('ready');
  await nextFrame(page);
}

const button = (page: Page) => page.getByRole('button', { name: /^(Interval|Interwał), / });
const favorites = (page: Page) => page.getByRole('group', { name: /^(Favorites|Ulubione)$/ }).getByRole('button');
const star = (page: Page, words: string) =>
  menu(page).getByRole('menuitemcheckbox', { name: `Favorite, ${words}`, exact: true });
const interval = (page: Page) => page.evaluate(() => window.chart.chart.state.interval);
const saved = (page: Page) => page.evaluate(() => window.chart.chart.saved);
const setSymbol = async (page: Page, symbol: string) => {
  await page.evaluate((symbol) => window.chart.chart.update({ symbol }), symbol);
  await expect.poll(() => page.evaluate(() => window.chart.chart.state.info?.id)).toBe(symbol);
};
const resize = async (page: Page, width: number) => {
  await page.evaluate((width) => (window.chart.box.style.width = `${width}px`), width);
  await nextFrame(page);
  await nextFrame(page);
};
const chart = (page: Page) => page.locator('[aria-roledescription=chart]');
const DEFAULTS = ['1m', '5m', '15m', '1h', '4h', '1D'];

test('the list: all intervals of the symbol by length under headings, one choice, and a press changes the chart', async ({
  page,
}) => {
  await mountIntervals(page);
  await expect(button(page)).toHaveAccessibleName('Interval, 1 hour');
  await button(page).click();
  await expect(menu(page)).toMatchAriaSnapshot(`
    - menu "Interval":
      - /children: equal
      - group "Seconds":
        - text: Seconds
        - menuitemradio "30s"
        - menuitemcheckbox "Favorite, 30 seconds"
      - group "Minutes":
        - text: Minutes
        - menuitemradio "1m"
        - menuitemcheckbox "Favorite, 1 minute" [checked]
        - menuitemradio "5m"
        - menuitemcheckbox "Favorite, 5 minutes" [checked]
        - menuitemradio "15m"
        - menuitemcheckbox "Favorite, 15 minutes" [checked]
      - group "Hours":
        - text: Hours
        - menuitemradio "1h" [checked]
        - menuitemcheckbox "Favorite, 1 hour" [checked]
        - menuitemradio "2h"
        - menuitemcheckbox "Favorite, 2 hours"
        - menuitemradio "4h"
        - menuitemcheckbox "Favorite, 4 hours" [checked]
      - group "Days and longer":
        - text: Days and longer
        - menuitemradio "1D"
        - menuitemcheckbox "Favorite, 1 day" [checked]
        - menuitemradio "1W"
        - menuitemcheckbox "Favorite, 1 week"
  `);
  await item(page, '2h').click();
  await expect(menu(page)).toHaveCount(0);
  expect(await interval(page)).toBe('2h');
  await expect(button(page)).toHaveAccessibleName('Interval, 2 hours');
  await expect(favorites(page).and(page.locator('[aria-pressed=true]'))).toHaveCount(0);
  expect([await saved(page), await errors(page)]).toEqual([{}, []]);
});

test('with the keyboard: up and down, right to the star, which leaves the list open, and "Default" at the end', async ({
  page,
}) => {
  await mountIntervals(page);
  await openWith(page, button(page));
  await expect(item(page, '1h')).toBeFocused();
  await page.keyboard.press('ArrowDown');
  await page.keyboard.press('ArrowRight');
  await expect(star(page, '2 hours')).toBeFocused();
  await page.keyboard.press('Enter');
  // The list has one item more now.
  await expect(star(page, '2 hours')).toBeFocused();
  await expect(star(page, '2 hours')).toBeChecked();
  expect(await saved(page)).toEqual({
    person: { intervalMenu: { favorites: [...DEFAULTS, '2h'].map((key) => ({ key })) } },
  });
  await page.keyboard.press('ArrowDown');
  await expect(star(page, '4 hours')).toBeFocused();
  await page.keyboard.press('Space');
  await expect(star(page, '4 hours')).not.toBeChecked();
  await page.keyboard.press('ArrowLeft');
  await expect(item(page, '4h')).toBeFocused();
  await page.keyboard.press('Enter');
  await expect(button(page)).toBeFocused();
  expect(await interval(page)).toBe('4h');
  await expect(favorites(page)).toHaveText(['1m', '5m', '15m', '1h', '2h', '1D']);

  await page.keyboard.press('Enter');
  await page.keyboard.press('End');
  await expect(item(page, 'Default')).toBeFocused();
  // It has no star.
  await page.keyboard.press('ArrowRight');
  await expect(item(page, 'Default')).toBeFocused();
  await page.keyboard.press('Enter');
  await expect(favorites(page)).toHaveText(DEFAULTS);
  expect([await saved(page), await interval(page)]).toEqual([{}, '4h']);
  await page.keyboard.press('Enter');
  await expect(item(page, 'Default')).toHaveCount(0);
});

test('nothing moves: not beside a favorite that is pressed, and not while the list is open', async ({ page }) => {
  await mountIntervals(page);
  const places = () =>
    page.locator('[data-part=top-row] button').evaluateAll((all) => all.map((each) => each.getBoundingClientRect().x));
  const before = await places();
  for (const [i, each] of DEFAULTS.entries()) {
    await favorites(page).nth(i).click();
    await expect(favorites(page).and(page.locator('[aria-pressed=true]'))).toHaveText([each]);
    expect([await interval(page), await places()]).toEqual([each, before]);
  }
  await button(page).click();
  const list = await menu(page).boundingBox();
  await star(page, '2 hours').click();
  await star(page, '1 minute').click();
  await nextFrame(page);
  await expect(star(page, '2 hours')).toBeChecked();
  expect([(await menu(page).boundingBox())!.x, await places()]).toEqual([list!.x, expect.arrayContaining(before)]);
  await expect(favorites(page)).toHaveText(DEFAULTS);
  await page.mouse.click(400, 300);
  await expect(favorites(page)).toHaveText(['5m', '15m', '1h', '2h', '4h', '1D']);
});

test('favorites that the symbol does not have stay in place, pale, and do nothing', async ({ page }) => {
  await mountIntervals(page);
  await expect(favorites(page).nth(3)).toHaveAttribute('title', '1 hour');
  await page.evaluate(() => window.chart.chart.update({ interval: '1D' }));
  await setSymbol(page, 'DAYS');
  await expect(favorites(page)).toHaveText(DEFAULTS);
  await expect(favorites(page).and(page.locator('[aria-disabled=true]'))).toHaveText(DEFAULTS.slice(0, -1));
  await expect(favorites(page).first()).toHaveAttribute('title', 'Not for this symbol');
  // Playwright itself would wait until it is on.
  await favorites(page).first().click({ force: true });
  expect(await interval(page)).toBe('1D');
  await button(page).click();
  await expect(menu(page).getByRole('menuitemradio')).toHaveText(['1D', '1W']);
  await page.keyboard.press('Escape');
  await setSymbol(page, 'MANY');
  await expect(favorites(page).and(page.locator('[aria-disabled=true]'))).toHaveCount(0);
});

/** 1m is a favorite, 30s is none. The page hears of a press in window.saved. */
const deny = (page: Page, hears: boolean) =>
  page.evaluate((hears) => {
    window.saved = [];
    const reason = 'Not for your account';
    window.intervals.update({
      denied: { '30s': reason, '1m': reason },
      onDenied: hears ? (interval: Interval) => void window.saved.push(interval) : undefined,
    });
  }, hears);

test('denied ones: a lock and the reason in the list, pale among the favorites, and no press or key changes the chart', async ({
  page,
}) => {
  await mountIntervals(page);
  await deny(page, false);
  await expect(favorites(page)).toHaveText(DEFAULTS);
  await expect(favorites(page).first()).toHaveAttribute('title', 'Not for your account');
  await expect(favorites(page).first()).toHaveAccessibleDescription('Not for your account');
  await expect(favorites(page).and(page.locator('[aria-disabled=true]'))).toHaveText(['1m']);
  await favorites(page).first().click({ force: true });
  await openWith(page, button(page));
  const locked = item(page, '30s');
  await expect(locked).toHaveAccessibleName('30s Not for your account');
  await expect(locked).toHaveAttribute('aria-disabled', 'true');
  await expect(locked.locator('svg')).toHaveCount(1);
  // The arrows reach it, so its reason is read out.
  await page.keyboard.press('Home');
  await expect(locked).toBeFocused();
  await page.keyboard.press('Enter');
  await locked.click({ force: true });
  await expect(menu(page)).toBeVisible();
  expect(await interval(page)).toBe('1h');

  // With the account that has them.
  await page.evaluate(() => window.intervals.update({ denied: undefined }));
  await item(page, '30s').click();
  expect(await interval(page)).toBe('30s');
  await favorites(page).first().click();
  expect([await interval(page), await errors(page)]).toEqual(['1m', []]);
});

test('denied ones with onDenied: the page hears of each press, and what it throws is reported', async ({ page }) => {
  await mountIntervals(page);
  await deny(page, true);
  await expect(favorites(page).first()).toHaveAttribute('aria-disabled', 'false');
  await expect(favorites(page).first()).toHaveCSS('filter', 'opacity(0.5)');
  await expect(favorites(page).nth(1)).toHaveCSS('filter', 'none');
  await favorites(page).first().click();
  await button(page).click();
  await item(page, '30s').click();
  await expect(menu(page)).toHaveCount(0);
  expect(await page.evaluate(() => window.saved)).toEqual(['1m', '30s']);
  await page.evaluate(() =>
    window.intervals.update({
      onDenied: () => {
        throw new Error('no page');
      },
    }),
  );
  await favorites(page).first().click();
  expect(await errors(page)).toEqual([expect.stringContaining('"onDenied" threw: no page')]);
  expect(await interval(page)).toBe('1h');
});

test('your page can still show a denied one: the chart has it, and the list says so with the lock', async ({
  page,
}) => {
  await mountIntervals(page, { options: { denied: { '30s': 'Not for your account' } } });
  await page.evaluate(() => window.chart.chart.update({ interval: '30s' }));
  await expect(button(page)).toHaveAccessibleName('Interval, 30 seconds');
  await button(page).click();
  await expect(item(page, '30s')).toBeChecked();
  await expect(item(page, '30s')).toHaveAccessibleName('30s Not for your account');
  await item(page, '1h').click();
  expect([await interval(page), await errors(page)]).toEqual(['1h', []]);
});

test('480 px: the favorites beside the button, 479 px: first in the list', async ({ page }) => {
  await mountIntervals(page, { width: 479 });
  await expect(favorites(page)).toHaveCount(0);
  await button(page).click();
  const groups = () =>
    menu(page)
      .getByRole('group')
      .evaluateAll((all) =>
        all.map((group) => [
          group.firstElementChild!.textContent,
          ...[...group.querySelectorAll('[role=menuitemradio]')].map((each) => each.textContent),
        ]),
      );
  const both = [
    ['Favorites', ...DEFAULTS],
    ['Seconds', '30s'],
    ['Hours', '2h'],
    ['Days and longer', '1W'],
  ];
  expect(await groups()).toEqual(both);
  // The order is another one only when the list opens again.
  await star(page, '2 hours').click();
  expect((await groups()).slice(0, 4)).toEqual(both);
  await page.keyboard.press('Escape');
  await button(page).click();
  expect((await groups())[0]).toEqual(['Favorites', '1m', '5m', '15m', '1h', '2h', '4h', '1D']);
  await page.keyboard.press('Escape');
  await resize(page, 480);
  await expect(favorites(page)).toHaveCount(7);
  // What has the focus goes, and the focus must not be nowhere.
  await favorites(page).first().focus();
  await resize(page, 479);
  await expect(favorites(page)).toHaveCount(0);
  await expect(chart(page)).toBeFocused();
  expect(await errors(page)).toEqual([]);
});

test.describe('a phone', () => {
  test.use({ hasTouch: true, viewport: { width: 406, height: 700 } });

  test('the star has 44 px of its own, and a tap on it chooses nothing', async ({ page, browserName }) => {
    await giveFinger(page, browserName);
    await mountIntervals(page, { width: 390 });
    await expect(button(page).locator('svg')).toHaveCount(0);
    await button(page).tap();
    expect(await isInside(page, 'menu')).toBe(true);
    const [own, beside] = [
      (await item(page, '5m').first().boundingBox())!,
      (await star(page, '5 minutes').boundingBox())!,
    ];
    expect([own.height, beside.width, beside.height]).toEqual([44, 44, 44]);
    expect(beside.x).toBeCloseTo(own.x + own.width, 1);
    await star(page, '5 minutes').tap();
    await expect(star(page, '5 minutes')).not.toBeChecked();
    await star(page, '5 minutes').tap();
    await expect(star(page, '5 minutes')).toBeChecked();
    expect(await interval(page)).toBe('1h');
    await item(page, '5m').tap();
    await expect(menu(page)).toHaveCount(0);
    expect(await interval(page)).toBe('5m');
  });
});

test('below a narrow chart it is the first button, wherever its module stands', async ({ page }) => {
  await open(page);
  await page.evaluate(() => {
    const { harness } = window;
    const { candles, chartType, line } = harness.chartTypes;
    window.chart = harness.mount({
      width: 390,
      bare: true,
      chart: { modules: [chartType({ available: [candles, line] }), harness.intervalMenu()] },
    });
  });
  const names = () =>
    page
      .locator('[data-part=dock], [data-part=top-row]')
      .getByRole('button')
      .evaluateAll((all) => all.map((each) => (each.ariaLabel ?? each.textContent!).split(/[,:]/)[0]));
  await expect.poll(names).toEqual(['Interval', 'Chart type']);
  await resize(page, 900);
  expect((await names())[0]).toBe('Chart type');
});

// The word for a day is the browser's own: WebKit on Linux says "doba".
test('in Polish', async ({ page }) => {
  await mountIntervals(page, { polish: true, options: { available: ['1h', '1D', '1W'] } });
  await expect(button(page)).toHaveAccessibleName('Interwał, 1 godzina');
  await button(page).click();
  await expect(menu(page)).toMatchAriaSnapshot(`
    - menu "Interwał":
      - /children: equal
      - group "Godziny":
        - text: Godziny
        - menuitemradio "1h" [checked]
        - menuitemcheckbox "Ulubiony, 1 godzina" [checked]
      - group "Dni i dłuższe":
        - text: Dni i dłuższe
        - menuitemradio "1D"
        - menuitemcheckbox /Ulubiony, 1 (dzień|doba)/ [checked]
        - menuitemradio "1W"
        - menuitemcheckbox "Ulubiony, 1 tydzień"
  `);
  // What the page does not offer is no favorite of this page either.
  await expect(favorites(page)).toHaveText(['1h', '1D']);
});

test('no favorites from the start: no empty box beside the button', async ({ page }) => {
  await mountIntervals(page, { options: { favorites: [] } });
  const box = page.locator('[data-part=top-row] [role=group]');
  await expect(box).toHaveCount(1);
  await expect(box).toBeHidden();
});

test('options and API: favorites of the page until the trader has some, and with a fixed list there are no stars', async ({
  page,
}) => {
  await mountIntervals(page, { options: { favorites: ['1D', '2h'] } });
  await expect(favorites(page)).toHaveText(['2h', '1D']);
  const call = (name: 'set' | 'update', keys: Interval[]) =>
    page.evaluate(
      ([name, keys]) => {
        const { intervalMenu } = window.chart.chart.modules as unknown as {
          intervalMenu: SettingsApi<IntervalSettings>;
        };
        intervalMenu[name]({ favorites: keys.map((key) => ({ key })) });
      },
      [name, keys] as const,
    );
  await call('update', ['4h']);
  await expect(favorites(page)).toHaveText(['4h']);
  await call('set', []);
  await expect(favorites(page)).toHaveCount(0);
  await call('update', ['1m']);
  await expect(favorites(page)).toHaveCount(0);

  await mountIntervals(page, { fixed: ['intervalMenu.favorites'] });
  await expect(favorites(page)).toHaveText(DEFAULTS);
  await button(page).click();
  await expect(menu(page).getByRole('menuitemradio')).toHaveCount(9);
  await expect(menu(page).getByRole('menuitemcheckbox')).toHaveCount(0);
  expect(await errors(page)).toEqual([]);
});

test('the end of the module while the list is open gives the focus to the chart, and leaves no observer', async ({
  page,
}) => {
  await countObservers(page);
  await mountIntervals(page);
  const before = await observers(page);
  await openWith(page, button(page));
  await page.evaluate(() => window.chart.chart.update({ modules: [] }));
  await expect(page.locator('[data-part=top-row]')).toHaveCount(0);
  await expect(chart(page)).toBeFocused();
  // Of the button, of the favorites, and of the width around the chart.
  expect([await observers(page), await errors(page)]).toEqual([before - 3, []]);
});

test('a button that is taken away closes its list, so that the page can open it again with one call', async ({
  page,
}) => {
  await mountIntervals(page);
  await openWith(page, button(page));
  await page.evaluate(() => window.intervals.update({ controls: false }));
  await expect(menu(page)).toHaveCount(0);
  expect(await page.evaluate(() => window.intervals.isOpen)).toBe(false);
  await expect(chart(page)).toBeFocused();
  await page.evaluate(() => window.intervals.open());
  await expect(menu(page)).toBeVisible();
  expect(await errors(page)).toEqual([]);
});
