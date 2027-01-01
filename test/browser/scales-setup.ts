import { expect, type Page } from '@playwright/test';
import type { AnyModule } from '../../src/module-types.ts';
import type { PriceScaleApi, ScaleChoice } from '../../src/scales.ts';
import type { Datafeed } from '../../src/types.ts';
import { nextFrame, open, recordTexts } from './chart-setup.ts';

interface Setup {
  symbol?: 'ACME' | 'OIL' | 'BTC';
  width?: number;
  barWidth?: number;
  legend?: false;
  initial?: ScaleChoice;
  controls?: boolean;
  polish?: boolean;
  locale?: string; // without texts of its own
  others?: boolean; // the other modules that have something above the chart
  percentAfter?: boolean; // a module after this one has the axis in percent, as next to another symbol
  waits?: boolean; // half of the prices are older ones, which come when the page calls window.arrive
  later?: boolean; // the module is there when the page calls window.arrive
}

declare global {
  interface Window {
    scaleApi: PriceScaleApi; // of window.chart
    savedScales: ScaleChoice[]; // what onChange got
    drawn: [top: number, middle: number, bottom: number][]; // the prices at three heights, in every frame with prices
    arrive(): void;
  }
}

/** A chart in window.chart with prices of examples/made-up-history.ts. */
export async function mountScales(page: Page, setup: Setup = {}): Promise<void> {
  await recordTexts(page);
  await open(page);
  await page.evaluate(
    ({
      symbol = 'ACME',
      width,
      barWidth,
      legend,
      initial,
      controls,
      polish,
      locale = 'en-US',
      others,
      percentAfter,
      waits,
      later,
    }) => {
      const { harness } = window;
      const { acme, historyFeed, oilOfApril2020, tenYears } = harness.history;
      const { candles, chartType, line } = harness.chartTypes;
      window.savedScales = [];
      window.states = [];
      window.drawn = [];
      const scales = harness.scales.priceScale({
        initial,
        controls,
        onChange: (choice) => window.savedScales.push(choice),
      });
      const probe: AnyModule = {
        name: 'probe',
        attach: ({ main }) =>
          void main.addLayer({
            draw: (_, { height, value }) => void window.drawn.push([value(0), value(height / 2), value(height)]),
          }),
      };
      const load = () => new Promise<typeof scales>((resolve) => (window.arrive = () => resolve(scales)));
      const own = [
        ...(others
          ? [harness.symbolSearch({ search: async () => [] }), chartType({ available: [candles, line] })]
          : []),
        later ? { title: 'Price scale', load } : scales,
        ...(others ? [harness.indicators({ available: [harness.sma] })] : []),
        probe,
        ...(percentAfter ? [harness.percentScale()] : []),
      ];
      const modules = (polish = false) => [harness.language(polish ? harness.pl : { locale }), ...own];
      const interval = symbol === 'BTC' ? '1W' : '1D';
      const datafeed = historyFeed({
        ACME: { bars: acme(), interval: '1D', tickSize: 0.01 },
        OIL: { bars: oilOfApril2020(), interval: '1D', tickSize: 0.01 },
        BTC: { bars: tenYears(), interval: '1W', tickSize: 0.01 },
      });
      const half: Datafeed['getBars'] = async ({ before }) => {
        if (before === undefined) {
          return acme().slice(60);
        }
        if (before < acme()[60]!.time) {
          return [];
        }
        return new Promise((resolve) => (window.arrive = () => resolve(acme().slice(0, 60))));
      };
      window.chart = harness.mount({
        width,
        bare: true,
        chart: {
          symbol,
          interval,
          timezone: 'Etc/UTC',
          legend,
          view: { barWidth },
          modules: modules(polish),
          datafeed: waits ? { ...datafeed, getBars: half } : datafeed,
          onChange: (state) => window.states.push(state),
        },
      });
      window.setLook = ({ polish }) => window.chart.chart.update({ modules: modules(polish) });
      window.scaleApi = (window.chart.chart.modules as unknown as { priceScale: PriceScaleApi }).priceScale;
    },
    setup,
  );
  await expect.poll(() => page.evaluate(() => window.chart.chart.state.status)).toBe('ready');
  await nextFrame(page);
}

/** For the calendar, before the page opens. The clock of Playwright does not reach it. */
export const setToday = (page: Page, day: string) =>
  page.addInitScript((day) => {
    if (typeof Temporal === 'object') {
      Temporal.Now.plainDateISO = () => Temporal.PlainDate.from(day);
    }
  }, day);

export const saved = (page: Page) => page.evaluate(() => window.savedScales);
export const button = (page: Page, name: string) => page.getByRole('button', { name, exact: true });
export const row = (page: Page) => page.locator('[data-part=top-row]');
