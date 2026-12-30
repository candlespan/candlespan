// How far a chart is zoomed is in its state, for the next one to start with.
import { expect, test, type Page } from '@playwright/test';
import type { ChartState } from '../../src/types.ts';
import { control, mount, nextFrame, noWebGl, open } from './chart-setup.ts';

declare global {
  interface Window {
    told: string[];
  }
}

const RESTED = 400; // more than the 300 ms of the chart

/** A chart that writes the bar widths and symbols that `onChange` gets into window.told. */
async function mountTelling(page: Page, barWidth?: number): Promise<void> {
  await mount(page);
  await page.evaluate((barWidth) => {
    window.chart.chart.destroy();
    window.chart.box.remove();
    window.told = [];
    const onChange = ({ status, barWidth }: ChartState) =>
      void (status === 'ready' && window.told.push(String(barWidth)));
    window.chart = window.harness.mount({ chart: { onChange, ...(barWidth !== undefined && { barWidth }) } });
  }, barWidth);
  await expect.poll(() => page.evaluate(() => window.chart.chart.state.status)).toBe('ready');
  await nextFrame(page);
  await page.evaluate(() => (window.told = []));
}
const told = (page: Page) => page.evaluate(() => window.told);
const barWidth = (page: Page) => page.evaluate(() => window.chart.chart.state.barWidth);
const picture = (page: Page) => page.evaluate(() => window.chart.canvas('base').toDataURL());

test('three zooms in a row: onChange once, and the next chart that gets the width draws the same', async ({ page }) => {
  await mountTelling(page);
  expect(await barWidth(page)).toBe(8);
  await page.evaluate(() => {
    const { controls } = window.chart.chart as unknown as {
      controls: { zoomBy(x: number, factor: number): void; toLatest(): void };
    };
    for (let i = 0; i < 3; i++) controls.zoomBy(400, 1.25);
    controls.toLatest();
  });
  expect([await told(page), await barWidth(page)]).toEqual([[], 8]);
  await expect.poll(() => told(page)).toEqual(['15.625']);
  await page.waitForTimeout(RESTED);
  expect(await told(page)).toHaveLength(1);
  await nextFrame(page);
  const before = await picture(page);
  await mountTelling(page, 15.625);
  expect(await barWidth(page)).toBe(15.625);
  expect(await picture(page)).toBe(before);
});

test('a drag to the side tells nobody, and another symbol keeps the zoom', async ({ page }) => {
  await mountTelling(page, 20);
  await control(page, 'panBy', 200, 0);
  await page.waitForTimeout(RESTED);
  expect(await told(page)).toEqual([]);
  await page.evaluate(() => window.chart.chart.update({ symbol: 'MSFT' }));
  expect(await barWidth(page)).toBe(20);
});

test('update of view: the state has it when update returns', async ({ page }) => {
  await mountTelling(page);
  const seen = await page.evaluate(() => {
    window.chart.chart.update({ view: { barWidth: 20 } });
    return [window.chart.chart.state.barWidth, window.told];
  });
  expect(seen).toEqual([20, ['20']]);
});

test('destroy right after a zoom: nobody is told, and the state has the new one', async ({ page }) => {
  await mountTelling(page);
  const width = await page.evaluate(() => {
    const { chart } = window.chart;
    (chart as unknown as { controls: { zoomBy(x: number, factor: number): void } }).controls.zoomBy(400, 2);
    chart.destroy();
    return chart.state.barWidth;
  });
  await page.waitForTimeout(RESTED);
  expect([width, await told(page)]).toEqual([16, []]);
});

test('without WebGL2 it has the limits too, and follows view', async ({ page }) => {
  await noWebGl(page);
  await open(page);
  const seen = await page.evaluate(() => {
    const { chart } = window.harness.mount({ chart: { barWidth: 200, view: { maxBarWidth: 40 }, onError() {} } });
    const first = chart.state.barWidth;
    chart.update({ view: { barWidth: 12 } });
    return [first, chart.state.barWidth];
  });
  expect(seen).toEqual([40, 12]);
});
