// A chart with a search for symbols to compare, and what a trader sees of them.
import { expect, type Page } from '@playwright/test';
import type { CompareApi, CompareOptions } from '../../src/compare.ts';
import type { ScaleChoice } from '../../src/scales.ts';
import type { ChartOptions } from '../../src/types.ts';
import type { ManyFeed } from '../helpers/others.ts';
import { nextFrame, open } from './chart-setup.ts';

declare global {
  interface Window {
    feed: ManyFeed;
    compared: object[][]; // what `onChange` got
    save: object | undefined; // what the chart has saved last
  }
}

const ACME = [100, 104, 108, 110, 115, 121];
const SPX = [50, 51, 52, 55, 52, 53];

interface Setup {
  options?: Pick<CompareOptions, 'initial' | 'max' | 'legend' | 'controls'>;
  width?: number;
  polish?: boolean;
  light?: boolean;
  saved?: object;
  chart?: Partial<ChartOptions<never>>;
  scale?: ScaleChoice; // with the module that lets a trader choose one
}

/** Days of ACME in window.chart, with a search that finds SPX, NDX and NONE, which cannot be loaded. */
export async function mount(
  page: Page,
  { options = {}, width = 800, polish, light, saved, chart = {}, scale }: Setup = {},
): Promise<void> {
  await open(page);
  await page.evaluate(
    ({ acme, spx, options, width, polish, light, saved, chart, scale }) => {
      const { harness } = window;
      const feed = (window.feed = new harness.ManyFeed());
      feed.has('ACME', '1D', acme);
      feed.has('SPX', '1D', spx);
      feed.has('NDX', '1D', [10, 11, 12, 11, 12, 13]);
      const found = ['SPX', 'NDX', 'NONE'].map((symbol) => ({ symbol, description: `Index ${symbol}` }));
      const search = async (text: string) => found.filter(({ symbol }) => symbol.includes(text.toUpperCase()));
      Object.assign(window, { compared: [], save: undefined });
      const modules = [
        ...(polish ? [harness.language(harness.pl)] : []),
        harness.theme(light ? harness.light : harness.dark),
        ...(scale ? [harness.scales.priceScale({ initial: scale })] : []),
        harness.symbolSearch({ search, delay: 0 }),
        harness.compare({ search, ...options, onChange: (symbols) => void window.compared.push(symbols) }),
      ];
      window.chart = harness.mount({
        bare: true,
        width,
        height: 400,
        chart: {
          ...chart,
          symbol: 'ACME',
          interval: '1D',
          datafeed: feed,
          modules,
          saved: saved as never,
          onSave: (next) => (window.save = next),
        },
      });
    },
    { acme: ACME, spx: SPX, options, width, polish, light, saved, chart, scale },
  );
  await expect.poll(() => page.evaluate(() => window.chart.chart.state.live)).toBe(true);
  await nextFrame(page);
}

/** The rows of compared symbols, and what stands behind each. */
export const rows = (page: Page) =>
  page.locator('[data-part=legend-row]').evaluateAll((all) =>
    all.flatMap((row) => {
      const [name, values] = row.children;
      const note = row.querySelector('[data-part=legend-note]')?.textContent;
      if (!values?.childElementCount && !note) {
        return []; // a line of the chart itself
      }
      return [
        name!.textContent,
        ...[...values!.children].map((value) => value.textContent),
        ...(note ? [`| ${note}`] : []),
      ].join(' ');
    }),
  );

export const button = (page: Page, name = 'Compare') => page.getByRole('button', { name, exact: true });
export const field = (page: Page, name = 'Add a symbol to compare') =>
  page.getByRole('combobox', { name, exact: true });
export const option = (page: Page, name: string | RegExp) => page.getByRole('option', { name });
export const labels = (page: Page) => page.evaluate(() => window.chart.chart.state.priceLabels);
export const active = (page: Page) =>
  page.evaluate(() =>
    (window.chart.chart.modules as unknown as { compare: CompareApi }).compare.active.map(({ symbol }) => symbol),
  );
export const errors = (page: Page) =>
  page.evaluate(() => window.chart.errors.map(({ code, message }) => `${code}: ${message}`));
/** What a screen reader hears of the field. */
export const news = (page: Page) => page.locator('[data-part=compare] > [aria-live]');

export async function add(page: Page, text: string): Promise<void> {
  await button(page).click();
  await expect(field(page)).toBeFocused();
  await page.keyboard.type(text);
  await option(page, /Index/).first().click();
}
