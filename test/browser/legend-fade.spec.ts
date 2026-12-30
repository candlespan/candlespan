// The legend stands on the chart without a background: the prices make room for it, and otherwise it gives way to them.
import { expect, test, type Page } from '@playwright/test';
import { control, mount, nextFrame } from './chart-setup.ts';
import { errors } from './modules-setup.ts';

/** How low the legend and its rows reach, and how high the prices, in CSS pixels from the top. */
const look = (page: Page) =>
  page.evaluate(() => {
    const { box, chart } = window.chart;
    type Layout = {
      view: object;
      visible: { from: number; to: number };
      panes: { axis: { y(value: number): number; range: object } }[];
    };
    const { layout } = (chart as unknown as { picture: { layout: Layout } }).picture;
    const { axis } = layout.panes[0]!;
    const bars = window.harness
      .generateBars(120, { step: 86_400_000 })
      .slice(layout.visible.from, layout.visible.to + 1);
    const part = (name: string) => box.querySelector<HTMLElement>(`[data-part=${name}]`)!;
    return {
      legend: part('legend-line').getBoundingClientRect().bottom - box.getBoundingClientRect().top,
      prices: axis.y(Math.max(...bars.map(({ high }) => high))),
      range: { ...axis.range },
      opacity: [part('legend'), part('legend-line')].map(({ style }) => style.opacity || '1'),
    };
  });

const withRow = async (page: Page, height = 300) => {
  await mount(page, { height });
  await page.evaluate(() => window.chart.chart.update({ modules: [window.harness.study('main')] }));
  await nextFrame(page);
};

test('the prices begin below the legend, and do not move while the crosshair does', async ({ page }) => {
  await withRow(page);
  const seen = await look(page);
  expect(seen.legend).toBe(50);
  expect(seen.prices).toBeGreaterThanOrEqual(seen.legend);
  for (const x of [30, 200, 600]) {
    await control(page, 'setCrosshair', { x, y: 200 });
    await nextFrame(page);
    expect(await look(page)).toEqual(seen);
  }
  // A low chart has no room to give away.
  await page.evaluate(() => void (window.chart.box.style.height = '200px'));
  await nextFrame(page);
  const low = await look(page);
  expect(low.prices).toBeLessThan(low.legend);
  expect(await errors(page)).toEqual([]);
});

test('over candles it fades while the pointer is on the chart, more so on the text, and with the keyboard never as much', async ({
  page,
}) => {
  await withRow(page);
  const opacity = async () => (await look(page)).opacity;
  // Scaled by hand and up, so that candles get under the text.
  await control(page, 'scalePrice', 0.9);
  await control(page, 'panBy', 0, -80);
  expect(await opacity()).toEqual(['1', '1']);
  await control(page, 'setCrosshair', { x: 500, y: 250 });
  await expect.poll(opacity).toEqual(['0.6', '0.6']);
  await control(page, 'setCrosshair', { x: 40, y: 14 });
  await expect.poll(opacity).toEqual(['0.15', '0.15']);
  await control(page, 'moveCrosshair', 1);
  await expect.poll(opacity).toEqual(['0.6', '0.6']);
  await control(page, 'setCrosshair', null);
  await expect.poll(opacity).toEqual(['1', '1']);
  await page.emulateMedia({ contrast: 'more' });
  await control(page, 'setCrosshair', { x: 500, y: 250 });
  await nextFrame(page);
  expect(await opacity()).toEqual(['1', '1']);
});

test('the first module that comes while the prices are faded has a faded line too', async ({ page }) => {
  await mount(page, { height: 300 });
  // Without a frame there are no prices yet to scale by hand.
  await nextFrame(page);
  await control(page, 'scalePrice', 0.9);
  await control(page, 'setCrosshair', { x: 500, y: 250 });
  const legend = page.locator('[data-part=legend]');
  // Up until a candle is under the text, whose width depends on the fonts of the machine.
  await expect
    .poll(async () => {
      await control(page, 'panBy', 0, -10);
      return legend.evaluate(({ style }) => style.opacity);
    })
    .toBe('0.6');
  await page.evaluate(() => window.chart.chart.update({ modules: [window.harness.study('main')] }));
  await expect(page.locator('[data-part=legend-line]')).toHaveCSS('opacity', '0.6');
  await expect(legend).toHaveCSS('opacity', '0.6');
});
