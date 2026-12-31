// How our six types look, and a type of the page next to them.
import { expect, test } from '@playwright/test';
import { dark } from '../../src/default-theme.ts';
import type { Layer } from '../../src/module-types.ts';
import { colored, nextFrame, open } from './chart-setup.ts';
import { mountTypes, pickType, shownType, typeButton } from './chart-types-setup.ts';
import { item } from './menu-setup.ts';
import { errors, rows } from './modules-setup.ts';

test.describe('screenshots', () => {
  test.use({ viewport: { width: 1080, height: 400 } });

  for (const theme of ['dark', 'light'] as const) {
    test(`all six types, ${theme}`, async ({ page }) => {
      await open(page);
      await page.evaluate((theme) => {
        const { harness } = window;
        const { area, bars, candles, chartType, heikinAshi, hollowCandles, line } = harness.chartTypes;
        Object.assign(document.body.style, { margin: '0', display: 'grid', gridTemplateColumns: 'repeat(3, 360px)' });
        window.charts = [candles, bars, line, area, hollowCandles, heikinAshi].map((type) =>
          harness.mount({
            theme,
            width: 360,
            height: 200,
            bars: 60,
            chart: { modules: [chartType({ available: [type] })] },
          }),
        );
      }, theme);
      await expect
        .poll(() => page.evaluate(() => window.charts.every(({ chart }) => chart.state.status === 'ready')))
        .toBe(true);
      await nextFrame(page);
      expect(await page.evaluate(() => window.charts.map(({ chart }) => chart.state.chartType))).toEqual([
        'candles',
        'bars',
        'line',
        'area',
        'hollow-candles',
        'heikin-ashi',
      ]);
      await expect(page).toHaveScreenshot(`six-types-${theme}.png`, { threshold: 0.05 });
    });
  }
});

test('a type of the page: its letter in the list, its color, and none of the candles', async ({ page }) => {
  await mountTypes(page, { available: ['candles', 'line', 'acme/dots'] });
  // The line of the last price has the color of a candle.
  await page.evaluate(() => window.chart.chart.update({ lastPrice: false }));
  await pickType(page, 'Dots');
  const seen = async (color: string) => [
    await colored(page, color),
    await colored(page, dark.up),
    await colored(page, dark.down),
  ];
  expect([await shownType(page), await seen(dark.text)]).toEqual(['acme/dots', [expect.any(Number), 0, 0]]);
  expect(await colored(page, dark.text)).toBeGreaterThan(500);
  await page.evaluate(() => window.typesApi.update({ color: '#ff00ff' }));
  await nextFrame(page);
  expect(await colored(page, '#ff00ff')).toBeGreaterThan(500);
  expect(await colored(page, dark.text)).toBe(0);
  await typeButton(page).click();
  await expect(item(page, 'Dots')).toHaveText('DDots');
  await expect(item(page, 'Line')).toHaveText('Line');
});

test('a type of the page that says derived is named in the legend, in the language of the page', async ({ page }) => {
  await open(page);
  const polish = await page.evaluate(() => {
    const { chartTypes, language, mount, pl } = window.harness;
    const layer: Layer = {
      draw(painter, { bars, from, to, x, y, theme }) {
        for (let i = from; i <= to; i++) {
          painter.rect(x(i) - 1.5, y((bars[i]!.high + bars[i]!.low) / 2) - 1.5, 3, 3, theme.text);
        }
      },
    };
    const averages = chartTypes.defineChartType({
      id: 'acme/averages',
      name: 'Mean prices',
      derived: true,
      layer: () => layer,
    });
    const types = chartTypes.chartType({ available: [averages, chartTypes.candles] });
    window.chart = mount({ chart: { modules: [types] } });
    Object.assign(window, {
      speakPolish: () =>
        window.chart.chart.update({
          modules: [types, language({ ...pl, texts: { ...pl.texts, 'Mean prices': 'Średnie' } })],
        }),
    });
    return pl.texts!['Mean prices'];
  });
  // Ours do not know it.
  expect(polish).toBe(undefined);
  await expect.poll(() => rows(page)).toEqual(['Mean prices']);
  await page.evaluate(() => (window as unknown as { speakPolish(): void }).speakPolish());
  await nextFrame(page);
  expect(await rows(page)).toEqual(['Średnie']);
  await expect(typeButton(page)).toHaveAccessibleName('Typ wykresu: Średnie');
  expect([await shownType(page), await errors(page)]).toEqual(['acme/averages', []]);
});
