// The usual chart of a broker: volume, indicators, chart types, the price scale and the symbol search together.
import { expect, test, type Page } from '@playwright/test';
import type { IndicatorsApi } from '../../src/indicators.ts';
import type { ChartSettingsApi } from '../../src/menus/chart-settings.ts';
import type { SavedChart } from '../../src/module-apis.ts';
import type { Datafeed } from '../../src/types.ts';
import type { SettingsApi, VolumeSettings } from '../../src/volume.ts';
import { open } from './chart-setup.ts';
import { pickType, shownType } from './chart-types-setup.ts';
import { item, scaleButton } from './menu-setup.ts';
import { errors, picture, rows } from './modules-setup.ts';
import { scale } from './scale-setup.ts';
import { field, find, matches } from './symbol-search-setup.ts';

declare global {
  interface Window {
    savesOfAll: number; // calls of `onSave`
  }
}

/** A chart with all modules. TINY has prices of a billionth, and QUIET has no volume. */
async function mountAll(page: Page, size: { width: number; height: number }, saved: unknown = {}): Promise<void> {
  await open(page);
  await page.evaluate(
    ([size, saved]) => {
      const { harness } = window;
      const { info } = new harness.FakeDatafeed();
      const datafeed: Datafeed = {
        resolveSymbol: async (symbol) => ({
          ...info,
          id: symbol,
          name: symbol,
          tickSize: symbol === 'TINY' ? 1e-8 : 0.01,
        }),
        async getBars({ symbol, before }) {
          if (before !== undefined) {
            return [];
          }
          const scale = symbol.id === 'TINY' ? 1e-9 : 1;
          return harness.generateBars(120, { step: 86_400_000 }).map(({ time, open, high, low, close, volume }) => ({
            time,
            open: open * scale,
            high: high * scale,
            low: low * scale,
            close: close * scale,
            volume: symbol.id === 'QUIET' ? undefined : volume,
          }));
        },
        subscribeBars: () => () => {},
      };
      const { asked, search } = harness.fakeSearch();
      window.asked = asked;
      const { chartSettings, symbolSearch, volume, indicators, sma, rsi } = harness;
      const { bars, candles, chartType, line } = harness.chartTypes;
      const studies = indicators({ available: [sma, rsi], initial: [{ id: 'sma' }, { id: 'rsi' }] });
      const types = chartType({ available: [candles, bars, line] });
      const modules = [
        symbolSearch({ search, delay: 10 }),
        types,
        harness.scales.priceScale(),
        volume(),
        studies,
        chartSettings(),
      ];
      window.chart = harness.mount({
        ...size,
        chart: { datafeed, modules, saved: saved as SavedChart, onSave: () => void window.savesOfAll++ },
      });
      window.savesOfAll = 0;
    },
    [size, saved] as const,
  );
}

for (const [name, width, height] of [
  ['desktop', 800, 500],
  ['phone', 320, 480],
] as const) {
  test(`${name}: volume and indicators follow a symbol that was picked in the search`, async ({ page }) => {
    await mountAll(page, { width, height });
    const pick = async (symbol: string) => {
      await field(page).click();
      await find(page, symbol, [{ symbol }]);
      await matches(page).first().click();
      await expect(page.locator('[data-part=legend]')).toContainText(symbol);
    };
    const volume = expect.stringMatching(/^Volume[\d.]+K?$/);
    const sma = expect.stringMatching(/^SMA 20\d+\.\d\d$/);
    const rsi = expect.stringMatching(/^RSI 14\d+\.\d$/);
    // WebKit on a busy Linux machine can hold back the frames of a new page for several seconds, and the values wait for one.
    await expect.poll(() => rows(page), { timeout: 20_000 }).toEqual([sma, volume, rsi]);
    await pickType(page, 'Line');
    await scaleButton(page).click();
    await item(page, 'Logarithmic').click();
    await pick('QUIET');
    await expect.poll(() => rows(page)).toEqual(['Log', sma, rsi]);
    await pick('TINY');
    await expect.poll(() => rows(page)).toEqual(['Log', expect.stringMatching(/^SMA 200\.\d{8}$/), volume, rsi]);
    expect([await shownType(page), await scale(page)]).toEqual(['line', 'logarithmic']);
    expect(await errors(page)).toEqual([]);
  });
}

test('all that a trader has set, out of one chart and into the next', async ({ page }) => {
  const size = { width: 800, height: 500 };
  const saved = () => page.evaluate(() => window.chart.chart.saved);
  await mountAll(page, size);
  await pickType(page, 'Line');
  await scaleButton(page).click();
  await item(page, 'Logarithmic').click();
  await page.evaluate(() => {
    const { volume, indicators, chartSettings } = window.chart.chart.modules as unknown as {
      volume: SettingsApi<VolumeSettings>;
      indicators: IndicatorsApi;
      chartSettings: ChartSettingsApi;
    };
    volume.set({ height: 0.4, opacity: 0.8 });
    // In this order: the next change takes the row with "Undo" away, which belongs to this visit.
    indicators.remove(indicators.active[0]!);
    indicators.add({ id: 'rsi' });
    chartSettings.set({ grid: false, upOnDark: '#11aa55', timezone: 'Asia/Tokyo' });
  });
  await page.mouse.move(400, 5);
  await expect.poll(() => rows(page)).toHaveLength(5);
  const before = [await saved(), await picture(page)] as const;
  // Neither what the page decides nor what somebody trades.
  expect(JSON.stringify(before[0])).not.toMatch(/AAPL|theme|language|order|account|quantity/i);
  await page.reload();
  await mountAll(page, size, before[0]);
  await expect.poll(() => picture(page)).toBe(before[1]);
  expect(await saved()).toEqual(before[0]);
  expect(await page.evaluate(() => window.savesOfAll)).toBe(0);
  expect(await errors(page)).toEqual([]);
});
