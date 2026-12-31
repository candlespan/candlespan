import { expect, test, type Page } from '@playwright/test';
import type { Drawn } from '../../src/chart/pane-frame.ts';
import type { ActiveIndicator } from '../../src/indicators.ts';
import { colored, expectCandles, nextFrame, open, recordTexts } from './chart-setup.ts';
import { layout } from './input-setup.ts';
import { errors, rows } from './modules-setup.ts';
import type { MountOptions } from './page.ts';

const ALL = [{ id: 'sma' }, { id: 'ema', inputs: { length: 50 } }, { id: 'rsi' }, { id: 'macd' }];

/** A chart with these indicators and without the menu, in window.chart. */
async function mountIndicators(
  page: Page,
  initial: ActiveIndicator[],
  { withVolume, ...options }: MountOptions & { withVolume?: boolean } = {},
): Promise<void> {
  await open(page);
  await page.evaluate(
    ({ initial, withVolume, options }) => {
      const { mount, volume, indicators, sma, ema, rsi, macd } = window.harness;
      const module = indicators({ available: [sma, ema, rsi, macd], initial: initial as never, controls: false });
      window.chart = mount({
        ...options,
        chart: { ...options.chart, modules: withVolume ? [volume(), module] : [module] },
      });
    },
    { initial, withVolume, options },
  );
}

const emit = (page: Page, change: { close: number; time?: number }) =>
  page.evaluate((change) => {
    const last = window.harness.generateBars(120, { step: 86_400_000 }).at(-1)!;
    const { time = last.time, close } = change;
    window.chart.feed.emit({ time, open: close, high: close, low: close, close });
  }, change);

test.describe('screenshots: volume, SMA, EMA, RSI and MACD together', () => {
  const sizes = {
    desktop: { width: 800, height: 600, deviceScaleFactor: 1 },
    phone: { width: 390, height: 600, deviceScaleFactor: 2 },
  };
  for (const [size, { width, height, deviceScaleFactor }] of Object.entries(sizes)) {
    test.describe(size, () => {
      test.use({ viewport: { width: width + 16, height: height + 16 }, deviceScaleFactor });

      for (const theme of ['dark', 'light'] as const) {
        test(theme, async ({ page }) => {
          await mountIndicators(page, ALL, {
            theme,
            width,
            height,
            bars: 300,
            chart: { timezone: 'Etc/UTC' },
            withVolume: true,
          });
          await expect
            .poll(() => rows(page))
            .toEqual([
              expect.stringMatching(/^SMA 20\d+\.\d\d$/),
              expect.stringMatching(/^EMA 50\d+\.\d\d$/),
              expect.stringMatching(/^Volume[\d.]+K$/),
              expect.stringMatching(/^RSI 14\d+\.\d$/),
              expect.stringMatching(/^MACD 12 26 9(-?\d\.\d{4}){3}$/),
            ]);
          // As for the chart alone: thin lines have little contrast.
          await expect(page.locator('body > div')).toHaveScreenshot(`${size}-${theme}.png`, { threshold: 0.05 });
          expect(await errors(page)).toEqual([]);
        });
      }
    });
  }
});

for (const [price, tickSize, macd] of [
  [100, 0.01, '0.0000'],
  [0.00000007, 0.00000001, '0.0000000000'],
] as const) {
  test(`a flat price of ${price}: no NaN on any axis`, async ({ page }) => {
    await recordTexts(page);
    const flat = Array.from({ length: 120 }, (_, i) => {
      const time = Date.UTC(2026, 0, 1 + i);
      return { time, open: price, high: price, low: price, close: price };
    });
    await mountIndicators(page, ALL, { pages: [flat], info: { tickSize } });
    await expect
      .poll(() => rows(page))
      .toEqual([
        `SMA 20${price.toFixed(tickSize === 0.01 ? 2 : 8)}`,
        `EMA 50${price.toFixed(tickSize === 0.01 ? 2 : 8)}`,
        'RSI 1450.0',
        `MACD 12 26 9${macd.repeat(3)}`,
      ]);
    const { panes } = await layout(page);
    expect(panes).toHaveLength(3);
    for (const { range, ticks } of panes) {
      expect(range!.max).toBeGreaterThan(range!.min);
      expect(ticks.length).toBeGreaterThan(0);
    }
    const texts = await page.evaluate(() =>
      (window as unknown as { texts: { text: string }[] }).texts.map(({ text }) => text),
    );
    expect(texts.length).toBeGreaterThan(10);
    expect(texts.filter((text) => /NaN|∞|undefined/.test(text))).toEqual([]);
    expect(await errors(page)).toEqual([]);
  });
}

test('bars in pages of 20: a gap until enough of them are loaded, then the value of the whole history', async ({
  page,
}) => {
  await open(page);
  const seen = await page.evaluate(async () => {
    const { mount, indicators, ema, generateBars } = window.harness;
    const bars = generateBars(400, { step: 86_400_000 });
    const pages = Array.from({ length: 20 }, (_, i) => bars.slice(400 - 20 * (i + 1), 400 - 20 * i));
    let release!: (bars: (typeof pages)[0]) => void;
    const third = new Promise<(typeof pages)[0]>((resolve) => (release = resolve));
    const { chart, box, feed, errors } = mount({
      width: 300,
      pages: [pages[0]!],
      chart: { modules: [indicators({ available: [ema], initial: [{ id: 'ema' }] })] },
    });
    feed.pages.push(pages[1]!, third, ...pages.slice(3));
    const row = () => box.querySelector('[data-part=legend-row]')?.textContent;
    const until = async (done: () => boolean) => {
      while (!done()) {
        await new Promise(requestAnimationFrame);
      }
      return row();
    };
    const { loader } = chart as unknown as { loader: { bars: unknown[]; complete: boolean } };
    const early = await until(() => loader.bars.length === 40 && row() !== undefined);
    release(pages[2]!);
    await until(() => loader.bars.length >= 200);
    for (let i = 0; i < 30; i++) {
      await new Promise(requestAnimationFrame);
    }
    const inputs = { length: 20, color: '#000000', width: 1 };
    const whole = ema.calculate(bars, inputs, {
      complete: true,
      symbol: new window.harness.FakeDatafeed().info,
      interval: '1D',
    }).value as number[];
    return { early, late: row(), loaded: loader.bars.length, complete: loader.complete, last: whole[399]!, errors };
  });
  expect(seen.early).toBe('EMA 20–');
  expect(seen.late).toBe(`EMA 20${seen.last.toFixed(2)}`);
  // 160 before the first visible one, and not all 400.
  expect(seen.loaded).toBeLessThan(240);
  expect(seen).toMatchObject({ complete: false, errors: [] });
});

test('an RSI of a price that stands still comes without scrolling, also when a page is not enough for it', async ({
  page,
}) => {
  await open(page);
  await page.evaluate(() => {
    const { mount, indicators, rsi, generateBars } = window.harness;
    const bars = generateBars(1000);
    const { close } = bars[749]!;
    // No trade in the last 250.
    for (let i = 750; i < 1000; i++) {
      bars[i] = { time: bars[i]!.time, open: close, high: close, low: close, close };
    }
    const pages = [bars.slice(700), bars.slice(400, 700), bars.slice(100, 400), bars.slice(0, 100)];
    window.chart = mount({
      pages,
      chart: { interval: '1m', modules: [indicators({ available: [rsi], initial: [{ id: 'rsi' }] })] },
    });
  });
  await expect.poll(() => rows(page)).toEqual([expect.stringMatching(/^RSI 14\d+\.\d$/)]);
  // And no more than it needs.
  for (let i = 0; i < 10; i++) {
    await nextFrame(page);
  }
  expect(await page.evaluate(() => window.chart.feed.calls.filter((call) => call.startsWith('bars')))).toHaveLength(2);
  expect(await errors(page)).toEqual([]);
});

test('an average of as many bars as there are is one value, and is seen as a dot', async ({ page }) => {
  for (const [length, dot] of [
    [120, true],
    [121, false],
  ] as const) {
    await mountIndicators(page, [{ id: 'sma', inputs: { length, width: 6, color: '#ff00ff' } }]);
    await expectCandles(page);
    await expect.poll(() => rows(page)).toEqual([dot ? expect.stringMatching(/^SMA 120\d+\.\d\d$/) : 'SMA 121–']);
    await nextFrame(page);
    const area = (await colored(page, '#ff00ff')) / (await page.evaluate(() => devicePixelRatio ** 2));
    // A circle of 6 CSS pixels has an area of 28, less at its smooth edge.
    expect(area).toBeGreaterThanOrEqual(dot ? 10 : 0);
    expect(area).toBeLessThanOrEqual(dot ? 32 : 0);
  }
});

test('a tick, a new bar and another symbol: always the values of the bars that are shown', async ({ page }) => {
  await mountIndicators(page, [
    { id: 'sma', inputs: { length: 1 } },
    { id: 'sma', inputs: { length: 2 } },
  ]);
  await expectCandles(page);
  const close = await page.evaluate(() => window.harness.generateBars(120, { step: 86_400_000 }).at(-2)!.close);
  await emit(page, { close: close + 2 });
  await nextFrame(page);
  expect(await rows(page)).toEqual([`SMA 1${(close + 2).toFixed(2)}`, `SMA 2${(close + 1).toFixed(2)}`]);
  await emit(page, { close: close + 4, time: Date.UTC(2026, 0, 121) });
  await nextFrame(page);
  expect(await rows(page)).toEqual([`SMA 1${(close + 4).toFixed(2)}`, `SMA 2${(close + 3).toFixed(2)}`]);

  const next = await page.evaluate(async () => {
    const { chart, feed, box } = window.chart;
    feed.pages = [[{ time: 0, open: 5, high: 5, low: 5, close: 5 }]];
    const texts = () => [...box.querySelectorAll('[data-part=legend-row]')].map((row) => row.textContent);
    chart.update({ symbol: 'MSFT' });
    const seen = new Set([texts().join()]);
    for (let i = 0; i < 20; i++) {
      await new Promise(requestAnimationFrame);
      seen.add(texts().join());
    }
    return [...seen];
  });
  // Nothing while it loads, and no average of two for one bar.
  expect(next).toEqual(['', 'SMA 15.00,SMA 2–']);
  expect(await errors(page)).toEqual([]);
});

test('a band leaves the candles their color, and lies between them', async ({ page }) => {
  await open(page);
  const seen = await page.evaluate(() => {
    const { mount, indicators, bollingerBands, pixel } = window.harness;
    // The first band ends at the 20th bar. The price of 98 lies in the bodies of all of these candles, and in the band.
    const bars = Array.from({ length: 60 }, (_, i) => ({
      time: i * 60_000,
      open: 100,
      high: 100,
      low: 94,
      close: i % 2 ? 97 : 94,
    }));
    const module = indicators({
      available: [bollingerBands],
      initial: [{ id: 'bollinger-bands', inputs: { opacity: 100 } }],
      controls: false,
    });
    const { chart, canvas } = (window.chart = mount({
      width: 800,
      pages: [bars],
      chart: { barWidth: 10, modules: [module] },
    }));
    return new Promise<Record<string, string>>((resolve) =>
      setTimeout(() => {
        const { x, y, from } = (chart as unknown as { picture: { drawn: Drawn } }).picture.drawn.frames[0]!;
        const at = (index: number) =>
          pixel(canvas('base'), Math.round(x(index) * devicePixelRatio), Math.round(y(98) * devicePixelRatio)).join();
        resolve({ first: String(from), outside: at(5), inside: at(40), between: at(40.5), beside: at(5.5) });
      }, 300),
    );
  });
  expect(seen.first).toBe('0');
  expect(seen.inside).toBe(seen.outside);
  expect(seen.between).not.toBe(seen.beside);
  expect(seen.between).not.toBe(seen.inside);
});

test('one indicator that throws: its row says so, prices and the others go on', async ({ page }) => {
  await open(page);
  await page.evaluate(() => {
    const { mount, indicators, defineIndicator, sma, rsi } = window.harness;
    const broken = defineIndicator({
      ...rsi,
      calculate: () => {
        throw new Error('boom');
      },
    });
    const module = indicators({ available: [broken, sma], initial: [{ id: 'rsi' }, { id: 'sma' }] });
    window.chart = mount({ chart: { modules: [module] } });
  });
  await expectCandles(page);
  for (const close of [101, 102]) {
    await emit(page, { close });
    await nextFrame(page);
    expect(await rows(page)).toEqual([expect.stringMatching(/^SMA 20\d/), 'RSI: error']);
    await expect(page.locator('[data-part=legend]')).toContainText(`Close\u00a0${close}.00`);
  }
  expect(await errors(page)).toEqual(['module-error Module "indicators": Indicator "rsi" failed: boom']);
});

for (const legend of [{ modules: false }, false] as const) {
  test(`one that throws says so also with legend: ${JSON.stringify(legend)}, the other rows stay away`, async ({
    page,
  }) => {
    await open(page);
    await page.evaluate((legend) => {
      const { mount, indicators, defineIndicator, sma, ema, volume } = window.harness;
      const broken = defineIndicator({
        ...sma,
        calculate: () => {
          throw new Error('boom');
        },
      });
      const module = indicators({ available: [broken, ema], initial: [{ id: 'sma' }, { id: 'ema' }] });
      window.chart = mount({ chart: { legend, modules: [module, volume()] } });
    }, legend);
    await expectCandles(page);
    await nextFrame(page);
    expect(await rows(page)).toEqual(['SMA: error']);
    await expect(page.locator('[data-part=legend-row]').getByText('SMA: error')).toBeVisible();
    expect(await errors(page)).toEqual(['module-error Module "indicators": Indicator "sma" failed: boom']);
  });
}
