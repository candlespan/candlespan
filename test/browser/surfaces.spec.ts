// Every list and dialog of a module that a page can open by code, at its own button or without one.
import { expect, test, type Page } from '@playwright/test';
import type { CompareApi } from '../../src/compare.ts';
import type { Surface } from '../../src/controls/surface.ts';
import type { AnyModule } from '../../src/module-types.ts';
import { nextFrame, open } from './chart-setup.ts';
import { errors } from './modules-setup.ts';
import type {} from './symbol-search-setup.ts'; // window.asked

declare global {
  interface Window {
    surfaces: Record<string, Surface>;
  }
}

const NAMES = [
  'chartType',
  'priceScale',
  'intervalMenu',
  'navigation',
  'symbolSearch',
  'compare',
  'layouts',
  'indicators',
  'settings',
] as const;

/** A chart with all of them, above it a field and at the lower right a button of the page that opens and closes the one in `window.asked`. */
async function mountAll(page: Page, { controls = true, width = 800, panels = false } = {}): Promise<void> {
  await open(page);
  await page.evaluate(
    ({ controls, width, panels }) => {
      const { harness } = window;
      const { asked, search } = harness.fakeSearch();
      window.asked = asked;
      const { bars, candles, chartType, line } = harness.chartTypes;
      const { sma, rsi } = harness;
      const modules = [
        ...[chartType({ available: [candles, bars, line], controls }), harness.scales.priceScale({ controls })],
        ...[
          harness.intervalMenu({ controls }),
          harness.navigation({ controls }),
          harness.symbolSearch({ search, controls }),
        ],
        ...[
          harness.compare({ search, controls }),
          harness.layouts({
            store: harness.layoutStore({ here: harness.localLayouts('ann') }),
            chart: 'main',
            controls,
          }),
        ],
        harness.indicators({ available: [sma, rsi], initial: [{ id: 'sma' }], controls }),
        harness.drawings({ available: harness.drawingTools, controls }),
        ...(panels
          ? [harness.chartSettings({ controls }), harness.marketInfo({ source: { info: () => ({}) }, controls })]
          : []),
      ] as unknown as AnyModule[];
      window.chart = harness.mount({ width, height: 400, chart: { modules } });
      const apis = window.chart.chart.modules as unknown as Record<
        string,
        Surface & {
          settings: { isOpen: boolean; open(item: unknown, at?: HTMLElement): void; close(): void };
          active: unknown[];
          list: Surface;
        }
      >;
      const { settings } = apis.indicators!;
      window.surfaces = {
        ...apis,
        settings: {
          get isOpen() {
            return settings.isOpen;
          },
          open: (at) => settings.open(apis.indicators!.active[0], at),
          close: () => settings.close(),
        },
        drawings: apis.drawings!.list,
      };
      const field = Object.assign(document.createElement('input'), { id: 'page-field' });
      const button = Object.assign(document.createElement('button'), { id: 'page-button', textContent: 'Ours' });
      Object.assign(button.style, { position: 'fixed', right: '40px', bottom: '40px' });
      button.onclick = () => {
        const surface = window.surfaces[button.value]!;
        if (surface.isOpen) surface.close();
        else surface.open(button);
      };
      document.body.append(field, button);
    },
    { controls, width, panels },
  );
  await expect(page.locator('[data-part=legend-row]').filter({ hasText: /SMA 20\s*\d/ })).toBeVisible();
  await nextFrame(page);
}

/** What the page has opened, away from the buttons of the chart. */
const opened = (page: Page) => page.locator('[data-part=opened-by-page] > *');
const button = (page: Page) => page.locator('#page-button');
const isOpen = (page: Page, name: string) => page.evaluate((name) => window.surfaces[name]!.isOpen, name);
const call = (page: Page, name: string, what: 'open' | 'close') =>
  page.evaluate(([name, what]) => window.surfaces[name]![what](), [name, what] as const);

for (const controls of [true, false]) {
  test(`at a button of the page, ${controls ? 'beside our own buttons' : 'without any of ours'}: one press opens, the next one closes`, async ({
    page,
  }) => {
    await mountAll(page, { controls });
    for (const name of NAMES) {
      await test.step(name, async () => {
        await page.evaluate(
          (name) => ((document.getElementById('page-button') as HTMLButtonElement).value = name),
          name,
        );
        await button(page).click();
        await expect(opened(page)).toHaveCount(1);
        expect(await isOpen(page, name)).toBe(true);
        // It has the focus, and stands above the button, because below it there is no room.
        await expect(
          opened(page)
            .locator(':focus')
            .or(opened(page).and(page.locator(':focus'))),
        ).toHaveCount(1);
        const [box, at] = [(await opened(page).boundingBox())!, (await button(page).boundingBox())!];
        const size = page.viewportSize()!;
        expect(box.y + box.height).toBeLessThanOrEqual(at.y);
        expect(box.y + box.height).toBeGreaterThan(at.y - 8);
        expect([box.x >= 0, box.y >= 0, box.x + box.width <= size.width]).toEqual([true, true, true]);
        await button(page).click();
        await expect(opened(page)).toHaveCount(0);
        expect(await isOpen(page, name)).toBe(false);
        await button(page).click();
        await expect(opened(page)).toHaveCount(1);
        await page.keyboard.press('Escape');
        await expect(opened(page)).toHaveCount(0);
        await expect(button(page)).toBeFocused();
      });
    }
    expect(await errors(page)).toEqual([]);
  });
}

test('without a button of ours and without an element it stands in the corner of the chart, and the focus goes back', async ({
  page,
}) => {
  await mountAll(page, { controls: false });
  await expect(page.locator('[aria-haspopup]:visible')).toHaveCount(0);
  const chart = (await page.locator('[aria-roledescription=chart]').boundingBox())!;
  for (const name of NAMES) {
    await test.step(name, async () => {
      await page.locator('#page-field').focus();
      await call(page, name, 'open');
      await expect(opened(page)).toHaveCount(1);
      const box = (await opened(page).boundingBox())!;
      expect([box.x - chart.x, box.y - chart.y].every((far) => far >= 0 && far < 20)).toBe(true);
      expect(box.y + box.height).toBeLessThanOrEqual(chart.y + chart.height);
      await call(page, name, 'close');
      await expect(opened(page)).toHaveCount(0);
      await expect(page.locator('#page-field')).toBeFocused();
      // A press somewhere else closes a list. The form stays: a trader looks at the chart meanwhile.
      if (name === 'settings') return;
      await call(page, name, 'open');
      await page.locator('#page-field').click();
      await expect(opened(page)).toHaveCount(0);
      expect(await isOpen(page, name)).toBe(false);
    });
  }
  expect(await errors(page)).toEqual([]);
});

test('one that the page opens closes the one before', async ({ page }) => {
  await mountAll(page, { controls: false });
  for (const name of [...NAMES, ...[...NAMES].reverse()]) {
    await call(page, name, 'open');
    await expect(opened(page)).toHaveCount(1);
    const open = await page.evaluate(() =>
      Object.keys(window.surfaces).filter((each) => window.surfaces[each]!.isOpen === true),
    );
    expect(open).toEqual([name]);
  }
});

test('without an element it opens at the button of the module, and the focus goes back to the page', async ({
  page,
}) => {
  await mountAll(page);
  for (const name of NAMES) {
    await test.step(name, async () => {
      await page.locator('#page-field').focus();
      await call(page, name, 'open');
      expect(await isOpen(page, name)).toBe(true);
      await expect(page.locator('#page-field')).not.toBeFocused();
      await expect(opened(page)).toHaveCount(0);
      await call(page, name, 'close');
      expect(await isOpen(page, name)).toBe(false);
      await expect(page.locator('#page-field')).toBeFocused();
    });
  }
  expect(await errors(page)).toEqual([]);
});

test('the list of drawings opens by code, in its pane, and the focus goes back', async ({ page }) => {
  await mountAll(page, { controls: false });
  await page.locator('#page-field').focus();
  await call(page, 'drawings', 'open');
  expect(await isOpen(page, 'drawings')).toBe(true);
  await expect(page.locator('#page-field')).not.toBeFocused();
  await page.keyboard.press('Escape');
  expect(await isOpen(page, 'drawings')).toBe(false);
  await expect(page.locator('#page-field')).toBeFocused();
});

test('a symbol that is picked in the field of the page, and one that is compared there', async ({ page }) => {
  await mountAll(page, { controls: false });
  const field = opened(page).getByRole('combobox');
  const pick = async (symbol: string) => {
    await page.keyboard.type(symbol);
    await expect.poll(() => page.evaluate(() => window.asked.at(-1)?.text)).toBe(symbol);
    await page.evaluate((symbol) => window.asked.at(-1)!.answer([{ symbol, name: symbol }]), symbol);
    await opened(page).getByRole('option', { name: symbol }).click();
  };
  await call(page, 'compare', 'open');
  await expect(field).toHaveAccessibleName('Add a symbol to compare');
  await pick('BETA');
  await expect
    .poll(() =>
      page.evaluate(() => (window.surfaces.compare as unknown as CompareApi).active.map(({ symbol }) => symbol)),
    )
    .toEqual(['BETA']);
  // It stays for the next one. Another field takes its place.
  await expect(field).toBeFocused();
  await call(page, 'symbolSearch', 'open');
  await expect(field).toHaveAccessibleName('Search symbols');
  expect(await isOpen(page, 'compare')).toBe(false);
  await pick('GAMMA');
  await expect(opened(page)).toHaveCount(0);
  expect(await page.evaluate(() => window.chart.chart.state.symbol)).toBe('GAMMA');
});

for (const controls of [true, false]) {
  test(`a panel beside the chart, ${controls ? 'with' : 'without'} our button: the same words, and the focus goes back to the page`, async ({
    page,
  }) => {
    await mountAll(page, { controls, panels: true });
    for (const name of ['chartSettings', 'marketInfo']) {
      await test.step(name, async () => {
        await page.evaluate(
          (name) => ((document.getElementById('page-button') as HTMLButtonElement).value = name),
          name,
        );
        // A list that is open goes, as with a press.
        await call(page, 'indicators', 'open');
        await page.locator('#page-field').focus();
        await page.evaluate((name) => window.surfaces[name]!.open(document.getElementById('page-button')!), name);
        expect([await isOpen(page, name), await isOpen(page, 'indicators')]).toEqual([true, false]);
        await expect(page.locator('#page-field')).not.toBeFocused();
        await page.keyboard.press('Escape');
        expect(await isOpen(page, name)).toBe(false);
        await expect(page.locator('#page-field')).toBeFocused();
        for (const isNow of [true, false]) {
          await button(page).click();
          expect(await isOpen(page, name)).toBe(isNow);
        }
      });
    }
    expect(await errors(page)).toEqual([]);
  });
}

test('what is no element of the page is told, and an API that has gone opens nothing', async ({ page }) => {
  await mountAll(page);
  const said = await page.evaluate(() => {
    const { chartType } = window.surfaces;
    let said = '';
    try {
      chartType!.open('#page-button' as unknown as HTMLElement);
    } catch (error) {
      said = String(error);
    }
    window.chart.chart.update({ modules: [] });
    chartType!.open();
    return [said, String(chartType!.isOpen)];
  });
  expect(said).toEqual(['TypeError: "open" takes an element of the page, got string', 'false']);
});
