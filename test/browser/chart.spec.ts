import { expect, test } from '@playwright/test';
import { expectCandles, mount, open, recordTexts } from './chart-setup.ts';

const up = [0, 255, 0, 255];
const down = [255, 0, 0, 255];
const black = [0, 0, 0, 255];
const gridGray = [64, 64, 64, 255];

test('draws candles', async ({ page }) => {
  await mount(page);
  await expectCandles(page);
  const found = await page.evaluate(() => {
    const h = window.harness;
    const canvas = window.chart.canvas('base');
    const dpr = devicePixelRatio;
    const bars = h.generateBars(120, { step: 86_400_000 });
    // The grid lines span the whole plot, so the last painted column is its right edge.
    const { data } = canvas.getContext('2d')!.getImageData(0, 0, canvas.width, canvas.height);
    let right = 0;
    for (let i = 0; i < data.length; i += 4) {
      if (data[i] || data[i + 1] || data[i + 2]) {
        right = Math.max(right, ((i / 4) % canvas.width) + 1);
      }
    }
    const width = right / dpr;
    const height = 500 - 28;
    const { from, to } = h.visibleRange(h.DEFAULT_VIEW, width, bars.length)!;
    const range = h.autoRange(bars, from, to, 0.01);
    const probe = (rising: boolean) => {
      let best = from;
      const size = (i: number) =>
        bars[i]!.close >= bars[i]!.open === rising ? Math.abs(bars[i]!.close - bars[i]!.open) : -1;
      for (let i = from; i < to; i++) {
        if (size(i) > size(best)) {
          best = i;
        }
      }
      const center = h.xOfIndex(h.DEFAULT_VIEW, width, bars.length, best) * dpr;
      const y = Math.round(h.yOfPrice(range, height, (bars[best]!.open + bars[best]!.close) / 2) * dpr);
      const top = Math.round(h.yOfPrice(range, height, Math.max(bars[best]!.open, bars[best]!.close)) * dpr);
      // Right of the wick, inside the body.
      return {
        body: h.pixel(canvas, Math.round(center + dpr), y),
        edge: h.pixel(canvas, Math.round(center + dpr), top),
        gap: h.pixel(canvas, Math.round(center + 4 * dpr), y),
      };
    };
    return { up: probe(true), down: probe(false) };
  });
  expect([found.up.edge, found.down.edge, found.down.body]).toEqual([up, down, down]);
  // A close above the open has a hole.
  expect([black, gridGray]).toContainEqual(found.up.body);
  for (const { gap } of [found.up, found.down]) {
    expect([black, gridGray]).toContainEqual(gap);
  }
});

test.describe('screenshots', () => {
  // The default of 0.2 is wider than the contrast of the grid, so a missing grid would pass.
  const screenshot = { threshold: 0.05 };

  for (const [title, name, look] of [
    ['without modules', 'dark', { bare: true }],
    ['theme(dark)', 'dark', { theme: 'dark' }],
    ['theme(light)', 'light', { theme: 'light' }],
  ] as const) {
    test(title, async ({ page }) => {
      await mount(page, { ...look, chart: { timezone: 'Etc/UTC' } });
      await expect(page.locator('[data-part=legend]')).toContainText('C');
      await expect(page.locator('body > div')).toHaveScreenshot(`${name}.png`, screenshot);
    });
  }

  test('5,000 bars at barWidth 0.5', async ({ page }) => {
    await mount(page, { bars: 5000, theme: 'dark' });
    await expect(page.locator('[data-part=legend]')).toContainText('C');
    await page.evaluate(async () => {
      // What input controls.
      const { controls } = window.chart.chart as unknown as {
        controls: { zoomBy(x: number, factor: number): void; toLatest(): void };
      };
      await new Promise(requestAnimationFrame);
      controls.zoomBy(0, 1 / 16);
      controls.toLatest();
    });
    await expect(page.locator('body > div')).toHaveScreenshot('dense.png', screenshot);
  });
});

test('follows its container', async ({ page }) => {
  await mount(page);
  await expectCandles(page);
  await page.evaluate(() => Object.assign(window.chart.box.style, { width: '400px', height: '300px' }));
  const sizes = () =>
    page.evaluate(() =>
      (['base', 'overlay'] as const).map((layer) => {
        const canvas = window.chart.canvas(layer);
        return [canvas.width, canvas.height, canvas.clientWidth, canvas.clientHeight];
      }),
    );
  const dpr = await page.evaluate(() => devicePixelRatio);
  await expect.poll(sizes).toEqual(Array(2).fill([400 * dpr, 300 * dpr, 400, 300]));
  await expectCandles(page);
});

test('hidden, then shown', async ({ page }) => {
  await mount(page, { hidden: true });
  await page.waitForFunction(() => window.chart.feed.calls.includes('subscribe'));
  await page.evaluate(() => new Promise(requestAnimationFrame));
  await page.evaluate(() => (window.chart.box.style.display = ''));
  await expectCandles(page);
  expect(await page.evaluate(() => window.chart.errors.length)).toBe(0);
});

test('legend', async ({ page }) => {
  await mount(page);
  const expected = await page.evaluate(() => {
    const { open, high, low, close } = window.harness.generateBars(120, { step: 86_400_000 }).at(-1)!;
    return { Open: open.toFixed(2), High: high.toFixed(2), Low: low.toFixed(2), Close: close.toFixed(2) };
  });
  const legend = page.locator('[data-part=legend]');
  await expect(legend).toContainText('AAPL · 1D');
  for (const [word, price] of Object.entries(expected)) {
    await expect(legend).toContainText(`${word} ${price}`);
  }
});

test('loads older history', async ({ page }) => {
  await mount(page, { bars: 30 });
  const first = await page.evaluate(() => window.harness.generateBars(30, { step: 86_400_000 })[0]!.time);
  await expect.poll(() => page.evaluate(() => window.chart.feed.calls)).toContain(`bars before ${first}`);
});

test('switching symbol', async ({ page }) => {
  await mount(page);
  await expectCandles(page);
  const after = await page.evaluate(async () => {
    const { chart, feed, canvas, box } = window.chart;
    feed.pages = [new Promise(() => {})];
    chart.update({ symbol: 'MSFT' });
    const legend = box.querySelector('[data-part=legend]')!.textContent;
    await new Promise(requestAnimationFrame);
    const base = canvas('base');
    return { legend, candles: window.harness.count(base, '#00ff00') + window.harness.count(base, '#ff0000') };
  });
  expect(after).toEqual({ legend: 'MSFT · 1D', candles: 0 });
});

test('timezone', async ({ page }) => {
  await recordTexts(page);
  const texts = async (timezone: string | undefined) => {
    await mount(page, { step: 3_600_000, chart: { interval: '1h', timezone } });
    await expectCandles(page);
    return page.evaluate(async () => {
      const { controls } = window.chart.chart as unknown as {
        controls: { setCrosshair(point: { x: number; y: number }): void };
      };
      // Over the last bar: it ends 5 bars of 8 px before the price axis.
      controls.setCrosshair({ x: 800 - 56 - 44, y: 100 });
      await new Promise(requestAnimationFrame);
      return (window as unknown as { texts: { text: string; x: number }[] }).texts;
    });
  };
  const utc = await texts(undefined);
  const tokyo = await texts('Asia/Tokyo');
  expect(utc.map((t) => t.text).join()).toContain('Jan 5, 23:00');
  expect(tokyo.map((t) => t.text).join()).toContain('Jan 6, 08:00');
  // Midnight in Tokyo comes 9 bars earlier than midnight UTC.
  const day = (list: typeof utc) => list.find((t) => t.text === '5')!.x;
  expect(day(utc) - day(tokyo)).toBeCloseTo(9 * 8, 5);

  await open(page);
  const invalid = await page.evaluate(() => {
    try {
      window.harness.mount({ chart: { timezone: 'Mars/Olympus' } });
      return null;
    } catch (error) {
      return [(error as Error).name, document.querySelector('canvas')];
    }
  });
  expect(invalid).toEqual(['RangeError', null]);
});

test('the time axis uses the locale', async ({ page }) => {
  await recordTexts(page);
  await mount(page, { locale: 'ja-JP' });
  await expectCandles(page);
  const texts = await page.evaluate(() =>
    (window as unknown as { texts: { text: string }[] }).texts.map((t) => t.text),
  );
  expect(texts).toContain('4月');
  expect(texts).not.toContain('Apr');
});

test('the crosshair price is a multiple of the tick', async ({ page }) => {
  await recordTexts(page);
  await mount(page, { priceOffset: 5000, info: { tickSize: 0.25 } });
  await expectCandles(page);
  const prices = await page.evaluate(async () => {
    const { controls } = window.chart.chart as unknown as {
      controls: { setCrosshair(point: { x: number; y: number }): void };
    };
    const { texts } = window as unknown as { texts: { text: string }[] };
    const found: number[] = [];
    for (let y = 100; y < 120; y++) {
      controls.setCrosshair({ x: 300, y });
      await new Promise(requestAnimationFrame);
      found.push(Number(texts.at(-2)!.text.replace(',', ''))); // the last text is the time under the crosshair
    }
    return found;
  });
  expect(prices.filter((price) => price > 5000)).toHaveLength(20);
  for (const price of prices) {
    expect(price % 0.25).toBe(0);
  }
});
