// The module that the guide for authors is built around, tested like one of ours.
import { expect, test, type Page } from '@playwright/test';
import type { View } from '../../src/scale/view.ts';
import type { Bar } from '../../src/types.ts';
import { control, expectCandles, nextFrame, open } from './chart-setup.ts';
import { errors, picture, rows, trackActive } from './modules-setup.ts';

// Rows of pixels are compared with prices, and a pixel is a CSS pixel only at this density.
test.use({ deviceScaleFactor: 1 });

const DAY = 86_400_000;

/** Quiet daily bars from 99 to 101, except for these highs and lows. */
function quietBars(count: number, spikes: Record<number, Partial<Bar>>, start = 0): Bar[] {
  return Array.from({ length: count }, (_, i) => ({
    time: Date.UTC(2026, 0, 1) + (start + i) * DAY,
    open: 100,
    high: 101,
    low: 99,
    close: 100,
    ...spikes[i],
  }));
}

/** Of the last 20 of 60 bars the highest price is 110 and the lowest 80. Before them there was a 120. */
const BARS = quietBars(60, { 30: { high: 120 }, 40: { low: 80 }, 45: { high: 110 }, 50: { low: 90 } });

interface Setup {
  pages?: Bar[][];
  length?: number;
  barWidth?: number;
}

/** A chart in window.chart with the module, which is in window.example too. The page after `pages` never arrives. */
async function mountHighLow(page: Page, { pages = [BARS], length, barWidth }: Setup = {}): Promise<void> {
  await open(page);
  await page.evaluate(
    ({ pages, length, barWidth }) => {
      window.example = window.harness.highLow({ length });
      const chart = { modules: [window.example], view: { barWidth } };
      window.chart = window.harness.mount({ pages: [...pages, 'pending'], chart });
    },
    { pages, length, barWidth },
  );
  await expectCandles(page);
  await nextFrame(page);
}

declare global {
  interface Window {
    example: ReturnType<Window['harness']['highLow']>;
    deliver(bars: Bar[]): void;
  }
}

interface Layout {
  width: number;
  view: View;
  visible: { to: number };
  panes: { height: number; axis: { range: { min: number; max: number } } }[];
}

/**
 * The lines that are painted, from top to bottom: the price, and how many of the last bars it goes over without a gap,
 * both read from the place in the picture.
 */
const lines = (page: Page) =>
  page.evaluate(() => {
    const { harness, chart } = window;
    const { width, view, visible, panes } = (chart.chart as unknown as { picture: { layout: Layout } }).picture.layout;
    const {
      height,
      axis: { range },
    } = panes[0]!;
    const { data } = chart.canvas('base').getContext('2d')!.getImageData(0, 0, width, Math.floor(height));
    // The color of the crosshair, which itself is on the other canvas.
    const color = parseInt(chart.chart.state.theme.crosshair.slice(1), 16);
    const isLine = (at: number) => ((data[at]! << 16) | (data[at + 1]! << 8) | data[at + 2]!) === color;
    const prices = [120, 115, 110, 105, 101, 99, 90, 80];
    const counts = Array.from({ length: visible.to + 1 }, (_, i) => i + 1);
    const leftOf = (count: number) =>
      harness.xOfIndex(view, width, counts.length, counts.length - count) - view.barWidth / 2;
    return Array.from({ length: Math.floor(height) }, (_, y) => {
      let left = width;
      while (left && isLine(4 * (y * width + left - 1))) {
        left--;
      }
      const price = prices.find((price) => Math.round(harness.yOfPrice(range, height, price)) === y) ?? `row ${y}`;
      const bars = left
        ? (counts.find((count) => Math.round(leftOf(count)) === left) ?? `column ${left}`)
        : 'all in view';
      return left < width ? [{ price, bars }] : [];
    }).flat();
  });

const update = (page: Page, options: object) =>
  page.evaluate((options) => {
    const { highLow } = window.chart.chart.modules as { highLow?: { update(options: object): void } };
    highLow!.update(options);
  }, options);

/** Both the lines and the row in the legend. */
async function expectPrices(
  page: Page,
  length: number,
  high: number,
  low: number,
  bars: unknown = length,
): Promise<void> {
  await nextFrame(page);
  expect(await rows(page)).toEqual([`High/Low ${length}${high.toFixed(2)}${low.toFixed(2)}`]);
  expect(await lines(page)).toEqual([high, low].map((price) => ({ price, bars })));
}

test('lines at the highest and the lowest price of the last bars, and a row in the legend', async ({ page }) => {
  await mountHighLow(page);
  await expectPrices(page, 20, 110, 80);
  expect(await errors(page)).toEqual([]);
});

test('a live bar moves them, and a new one pushes the oldest out', async ({ page }) => {
  await mountHighLow(page);
  const emit = (bar: Bar) => page.evaluate((bar) => window.chart.feed.emit(bar), bar);
  await emit({ ...BARS.at(-1)!, high: 115 });
  await expectPrices(page, 20, 115, 80);
  await emit({ ...BARS.at(-1)!, time: BARS.at(-1)!.time + DAY });
  await expectPrices(page, 20, 115, 90);
});

test('a new symbol: nothing of the old one while it loads, then its own prices', async ({ page }) => {
  await mountHighLow(page);
  const next = quietBars(60, { 55: { high: 105 } });
  await page.evaluate(() => {
    window.chart.feed.pages = [new Promise((deliver) => (window.deliver = deliver))];
    window.chart.chart.update({ symbol: 'MSFT' });
  });
  await nextFrame(page);
  expect(await rows(page)).toEqual([]);
  await page.evaluate((next) => window.deliver(next), next);
  await expectCandles(page);
  await expectPrices(page, 20, 105, 99);
});

test('no line and no price as long as too few bars are loaded, then the right ones', async ({ page }) => {
  await open(page);
  const [older, newer] = [BARS.slice(0, 40), BARS.slice(40)];
  await page.evaluate((newer) => {
    const { harness } = window;
    window.chart = harness.mount({ pages: [newer], chart: { modules: [harness.highLow({ length: 35 })] } });
    window.chart.feed.pages.push(new Promise((deliver) => (window.deliver = deliver)));
  }, newer);
  await expectCandles(page);
  await nextFrame(page);
  expect(await rows(page)).toEqual(['High/Low 35']);
  expect(await lines(page)).toEqual([]);
  await page.evaluate((older) => window.deliver(older), older);
  await expect.poll(() => rows(page)).toEqual(['High/Low 35120.0080.00']);
  await expectPrices(page, 35, 120, 80);
});

test('a symbol with fewer bars than that has the prices of all its bars', async ({ page }) => {
  await open(page);
  await page.evaluate((bars) => {
    const { harness } = window;
    // The next page is empty, which means that there is nothing older.
    window.chart = harness.mount({ pages: [bars], chart: { modules: [harness.highLow({ length: 500 })] } });
  }, BARS);
  await expect.poll(() => rows(page)).toEqual(['High/Low 500120.0080.00']);
  await expectPrices(page, 500, 120, 80, BARS.length);
});

test('it makes the chart load as many bars as it needs', async ({ page }) => {
  await open(page);
  await page.evaluate(() => {
    const { harness } = window;
    const all = harness.generateBars(2000, { step: 86_400_000 });
    window.chart = harness.mount({ pages: ['pending'], chart: { modules: [harness.highLow({ length: 700 })] } });
    window.chart.feed.getBars = async ({ before = Infinity }) => all.filter((bar) => bar.time < before).slice(-50);
    window.chart.chart.reload();
  });
  await expect.poll(async () => (await rows(page))[0]).toMatch(/^High\/Low 700\d/);
  // Also when it needs more than before.
  await update(page, { length: 1000 });
  await expect.poll(async () => (await rows(page))[0]).toMatch(/^High\/Low 1000\d/);
});

test('the axis has room for both lines, but not while their bars are out of view', async ({ page }) => {
  // Fewer than 20 bars fit, and the 80 is not among them.
  await mountHighLow(page, { barWidth: 60 });
  await expectPrices(page, 20, 110, 80, 'all in view');
  await control(page, 'panBy', 60 * 35, 0);
  await nextFrame(page);
  expect(await lines(page)).toEqual([]);
  const { min, max } = await page.evaluate(
    () => (window.chart.chart as unknown as { picture: { layout: Layout } }).picture.layout.panes[0]!.axis.range,
  );
  expect(min).toBeGreaterThan(95);
  expect(max).toBeLessThan(125);
});

test('update changes it while it runs, and a wrong value changes nothing', async ({ page }) => {
  await mountHighLow(page);
  await update(page, { length: 35 });
  await expectPrices(page, 35, 120, 80);
  for (const [options, reason] of [
    [{ length: 0 }, '"length" has to be a whole number from 1 on, not 0'],
    [{ length: 2.5 }, 'not 2.5'],
    [{ lenght: 5 }, 'unknown option "lenght"'],
  ] as const) {
    await expect(update(page, options)).rejects.toThrow(reason);
  }
  // What is left out stays, and undefined is the default.
  await update(page, {});
  await expectPrices(page, 35, 120, 80);
  await update(page, { length: undefined });
  await expectPrices(page, 20, 110, 80);
  expect(await errors(page)).toEqual([]);
  // The same check in the call that creates it.
  await expect(page.evaluate(() => void window.harness.highLow({ length: NaN }))).rejects.toThrow('not NaN');
});

test('the lines and the texts follow the theme, and the label the language', async ({ page }) => {
  await mountHighLow(page);
  const color = () =>
    page
      .locator('[data-part=legend-row]')
      .getByText(/^80/)
      .evaluate((each) => getComputedStyle(each).color);
  expect(await color()).toBe('rgb(255, 255, 255)');
  await page.evaluate(() => {
    const { chart, example, harness } = window;
    const words = harness.language({ locale: 'de', texts: { 'High/Low': 'Hoch/Tief' } });
    const theme = harness.theme({ ...harness.colors, text: '#123456', crosshair: '#ff00ff' });
    chart.chart.update({ modules: [example, theme, words] });
  });
  await nextFrame(page);
  expect(await rows(page)).toEqual(['Hoch/Tief 20110,0080,00']);
  expect(await color()).toBe('rgb(18, 52, 86)');
  expect(await lines(page)).toEqual([
    { price: 110, bars: 20 },
    { price: 80, bars: 20 },
  ]);
});

test('one module in two charts: each has its own length', async ({ page }) => {
  await mountHighLow(page);
  const texts = await page.evaluate(async (bars) => {
    const { chart, example, harness } = window;
    const other = harness.mount({ pages: [bars], chart: { modules: [example] } });
    const { highLow } = (await other.chart.ready()) as { highLow: { update(options: object): void } };
    highLow.update({ length: 35 });
    chart.chart.update({ grid: false }); // or the first one would not even be asked again
    for (let i = 0; i < 5; i++) {
      await new Promise(requestAnimationFrame);
    }
    return [chart, other].map(({ box }) => box.querySelector('[data-part=legend-row]')!.textContent);
  }, BARS);
  expect(texts).toEqual(['High/Low 20110.0080.00', 'High/Low 35120.0080.00']);
});

test('it leaves nothing behind, in the chart and around it', async ({ page }) => {
  await trackActive(page);
  await mountHighLow(page);
  await page.evaluate(() => window.chart.chart.update({ modules: undefined }));
  await nextFrame(page);
  const around = () => page.evaluate(() => [document.documentElement.outerHTML, window.active.size]);
  const look = async () => [await picture(page), ...(await around())];
  const without = await look();
  await page.evaluate(() => window.chart.chart.update({ modules: [window.example] }));
  await expectPrices(page, 20, 110, 80);
  expect(await look()).not.toEqual(without);
  await page.evaluate(() => window.chart.chart.update({ modules: undefined }));
  await nextFrame(page);
  expect(await look()).toEqual(without);
});

test('an error in it leaves the candles alone', async ({ page }) => {
  await mountHighLow(page);
  await page.evaluate(() => {
    const { chart, example } = window;
    const broken: typeof example = {
      name: 'highLow',
      attach(own) {
        const format = () => {
          throw new Error('boom');
        };
        return example.attach({ ...own, main: { ...own.main, format } });
      },
    };
    chart.chart.update({ modules: [broken] });
  });
  await nextFrame(page);
  expect(await rows(page)).toEqual(['highLow: error']);
  expect(await lines(page)).toEqual([]);
  expect(await errors(page)).toEqual(['module-failed Module "highLow" failed: boom']);
  await expectCandles(page);
  await page.evaluate((bar) => window.chart.feed.emit({ ...bar, close: 100.5 }), BARS.at(-1)!);
  await expect(page.locator('[data-part=legend]')).toContainText('100.50');
});
