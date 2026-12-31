import { expect, type Page } from '@playwright/test';
import type { ChartTypeApi, ChartTypeDefinition, TypeChoice } from '../../src/chart-types.ts';
import { nextFrame, open, recordTexts } from './chart-setup.ts';
import { item, typeButton } from './menu-setup.ts';

export { typeButton };

export interface TypesSetup {
  width?: number;
  height?: number;
  polish?: boolean;
  light?: boolean;
  available?: string[]; // ids of ours, or 'acme/dots'
  initial?: string;
  controls?: boolean;
  dotsFail?: boolean; // `acme/dots` throws, until the page sets window.dotsFail to false
}

declare global {
  interface Window {
    typesApi: ChartTypeApi; // of window.chart
    savedTypes: TypeChoice[]; // what onChange got
    dotsFail: boolean;
    dotsEnd?: Promise<void>; // what `draw` of `acme/dots` returns
  }
}

/** A chart in window.chart with chart types, the volume and an SMA. Only the types have something above the chart. */
export async function mountTypes(page: Page, setup: TypesSetup = {}): Promise<void> {
  await recordTexts(page);
  await open(page);
  await page.evaluate(
    ({
      width,
      height,
      polish,
      light,
      available = ['candles', 'bars', 'line'],
      initial,
      controls,
      dotsFail = false,
    }) => {
      const { harness } = window;
      const { chartType, defineChartType, ...others } = harness.chartTypes;
      window.dotsFail = dotsFail;
      window.savedTypes = [];
      const dots = defineChartType({
        id: 'acme/dots',
        name: 'Dots',
        layer: ({ color }) => ({
          draw(painter, { bars, from, to, x, y, theme }) {
            if (window.dotsFail) {
              throw new Error('boom');
            }
            for (let i = from; i <= to; i++) {
              painter.rect(x(i) - 1.5, y(bars[i]!.close) - 1.5, 3, 3, color ?? theme.text);
            }
            return window.dotsEnd;
          },
        }),
      });
      const all: ChartTypeDefinition[] = [...Object.values(others), dots];
      const onChange = (choice: TypeChoice) => window.savedTypes.push(choice);
      const types = chartType({
        available: available.map((id) => all.find((type) => type.id === id)!),
        initial,
        controls,
        onChange,
      });
      const own = [
        types,
        harness.volume(),
        harness.indicators({ available: [harness.sma], initial: [{ id: 'sma' }], controls: false }),
      ];
      const modules = ({ polish, light }: Parameters<typeof window.setLook>[0]) => [
        harness.theme(light ? harness.light : harness.dark),
        harness.language(polish ? harness.pl : { locale: 'en-US' }),
        ...own,
      ];
      window.chart = harness.mount({
        width,
        height,
        bare: true,
        chart: { timezone: 'Etc/UTC', modules: modules({ polish, light }) },
      });
      window.setLook = (look) => window.chart.chart.update({ modules: modules(look) });
      window.typesApi = (window.chart.chart.modules as unknown as { chartType: ChartTypeApi }).chartType;
    },
    setup,
  );
  await expect(page.locator('[data-part=legend]')).toContainText(/\d/);
  await nextFrame(page);
}

export async function pickType(page: Page, name: string): Promise<void> {
  await typeButton(page).click();
  await item(page, name).click();
  await nextFrame(page);
}

/** The type that is shown. */
export const shownType = (page: Page) => page.evaluate(() => window.chart.chart.state.chartType);

export interface Readings {
  name: string; // of the chart, for a screen reader
  legend: string[]; // the texts of all rows
  axis: string[]; // the texts on the axes of one frame
}

/** Everything that can be read on the chart now. */
export const readings = (page: Page): Promise<Readings> =>
  page.evaluate(async () => {
    const { box, chart } = window.chart;
    const { texts } = window as unknown as { texts: { text: string }[] };
    texts.length = 0;
    (chart as unknown as { picture: { invalidate(): void } }).picture.invalidate();
    await new Promise(requestAnimationFrame);
    const rows = box.querySelectorAll('[data-part=legend], [data-part=legend-row]');
    return {
      name: box.querySelector('[role=group]')!.getAttribute('aria-label')!,
      legend: [...rows].map((row) => row.textContent!),
      axis: texts.map(({ text }) => text),
    };
  });
