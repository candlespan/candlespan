import { expect, test, type Page } from '@playwright/test';
import type { SettingsApi, VolumeOptions, VolumeSettings } from '../../src/volume.ts';
import { mount, nextFrame, open } from './chart-setup.ts';
import { errors, rows } from './modules-setup.ts';

// Pixels are counted, and a pixel is a CSS pixel only at this density.
test.use({ deviceScaleFactor: 1 });

const BEHIND = { pane: 'main', color: 'direction' } as const;

/** A chart in window.chart with the volume module, its theme and language from `options`. */
async function mountVolume(page: Page, options: Partial<VolumeOptions> = {}, theme: 'dark' | 'light' = 'dark') {
  await open(page);
  await page.evaluate(
    ({ options, theme }) => {
      const modules = [window.harness.volume(options)];
      window.chart = window.harness.mount({ theme, chart: { timezone: 'Etc/UTC', modules } });
    },
    { options, theme },
  );
  await expect.poll(() => rows(page)).toEqual([expect.stringMatching(/^Volume.+/)]);
}

const update = (page: Page, options: Partial<VolumeOptions>) =>
  page.evaluate((options) => {
    (window.chart.chart.modules as unknown as { volume: { update(options: object): void } }).volume.update(options);
  }, options);

test('what the trader sets is drawn at once, and the page changes nothing after it', async ({ page }) => {
  await mountVolume(page);
  const act = (name: 'set' | 'update', options: VolumeOptions) =>
    page.evaluate(
      ([name, options]) => {
        (window.chart.chart.modules as unknown as { volume: SettingsApi<VolumeSettings> }).volume[name](options);
      },
      [name, options] as const,
    );
  await act('set', { pane: 'main' });
  await expect.poll(async () => (await panes(page)).length).toBe(1);
  await act('update', { pane: 'own' });
  await nextFrame(page);
  expect(await panes(page)).toHaveLength(1);
  await act('set', { pane: undefined });
  await expect.poll(async () => (await panes(page)).length).toBe(2);
});

for (const theme of ['dark', 'light'] as const) {
  test(`screenshot, ${theme}`, async ({ page }) => {
    await mountVolume(page, {}, theme);
    await expect(page.locator('body > div')).toHaveScreenshot(`volume-pane-${theme}.png`, { threshold: 0.05 });
  });

  test(`screenshot, behind the candles, ${theme}`, async ({ page }) => {
    await mountVolume(page, BEHIND, theme);
    await expect(page.locator('body > div')).toHaveScreenshot(`volume-${theme}.png`, { threshold: 0.05 });
  });
}

type Panes = {
  layout: {
    panes: { top: number; height: number; ticks: number[]; axis: { range: { min: number; max: number } } | null }[];
  } | null;
};

/** None before the first frame. */
const panes = (page: Page) =>
  page.evaluate(() =>
    ((window.chart.chart as unknown as { picture: Panes }).picture.layout?.panes ?? []).map(
      ({ top, height, ticks, axis }) => ({
        top,
        height,
        ticks,
        range: axis && { min: axis.range.min, max: axis.range.max },
      }),
    ),
  );

test('the axis of the pane begins at 0, and a tick is written at the height where a column of it ends', async ({
  page,
}) => {
  await mountVolume(page);
  const [main, own, ...more] = await panes(page);
  expect(more).toEqual([]);
  expect(own!.top).toBe(main!.height);
  expect(own!.range!.min).toBe(0);
  expect(own!.ticks[0]).toBe(0);
  expect(own!.ticks.length).toBeGreaterThan(1);
});

test('a symbol without volume, or only with 0, has the prices alone, until a bar with volume comes', async ({
  page,
}) => {
  await open(page);
  await page.evaluate(() => {
    const { harness } = window;
    const bars = harness
      .generateBars(120, { step: 86_400_000 })
      .map((bar, i) => ({ ...bar, volume: i % 2 ? 0 : undefined }));
    window.chart = harness.mount({ pages: [bars], chart: { modules: [harness.volume()] } });
  });
  await expect.poll(async () => (await panes(page)).length).toBe(1);
  expect(await rows(page)).toEqual([]);
  await page.evaluate(() => {
    const bar = window.harness.generateBars(120, { step: 86_400_000 }).at(-1)!;
    window.chart.feed.emit({ ...bar, volume: 5 });
  });
  await expect.poll(() => rows(page)).toEqual(['Volume5']);
  expect(await panes(page)).toHaveLength(2);
  expect(await errors(page)).toEqual([]);
});

test('at a width of 320 the pane has its columns, its row and an axis', async ({ page }) => {
  await open(page);
  await page.evaluate(() => {
    const { harness } = window;
    window.chart = harness.mount({
      width: 320,
      height: 300,
      theme: 'dark',
      chart: { timezone: 'Etc/UTC', modules: [harness.volume()] },
    });
  });
  await expect.poll(() => rows(page)).toEqual([expect.stringMatching(/^Volume.+/)]);
  await expect(page.locator('body > div')).toHaveScreenshot('volume-pane-320.png', { threshold: 0.05 });
});

/** The color of the lowest pixel row in the middle of the last column, and what the main pane is scaled to. */
const look = (page: Page) =>
  page.evaluate(() => {
    type Picture = {
      layout: {
        view: { barWidth: number; rightOffset: number };
        width: number;
        height: number;
        panes: { axis: { range: object } }[];
      };
    };
    const { picture } = window.chart.chart as unknown as { picture: Picture };
    const { view, width, height, panes } = picture.layout;
    const x = Math.round(width - (view.rightOffset + 0.5) * view.barWidth) + 1;
    return { column: window.harness.pixel(window.chart.canvas('base'), x, height - 1), range: panes[0]!.axis.range };
  });

test('any CSS color of a theme, also a translucent one, with the opacity on top; the price range stays', async ({
  page,
}) => {
  await open(page);
  await page.evaluate(() => {
    const { harness } = window;
    const colors = { ...harness.colors, grid: '#000000', up: 'hsl(120 100% 50%)', down: 'rgb(255 0 0 / 0.5)' };
    // Without a legend, whose row would need room.
    window.chart = harness.mount({ theme: colors, chart: { legend: false } });
  });
  await nextFrame(page);
  const plain = await look(page);
  expect(plain.column).toEqual([0, 0, 0, 255]);
  await page.evaluate((options) => window.chart.chart.update({ modules: [window.harness.volume(options)] }), BEHIND);
  await nextFrame(page);
  const half = await look(page);
  expect(half.range).toEqual(plain.range);
  // The last bar is a falling one: half of the half that the theme color has.
  const [red, green, blue] = half.column;
  expect(red).toBeGreaterThanOrEqual(63);
  expect(red).toBeLessThanOrEqual(65);
  expect([green, blue]).toEqual([0, 0]);
  expect(await errors(page)).toEqual([]);
});

test('update changes the picture and the legend at once, a bad value changes nothing', async ({ page }) => {
  await mountVolume(page, BEHIND);
  const painted = () => page.evaluate(() => window.chart.canvas('base').toDataURL());
  const before = await painted();
  await update(page, { height: 0.6 });
  await nextFrame(page);
  const taller = await painted();
  expect(taller).not.toBe(before);
  await expect(update(page, { height: 2 })).rejects.toThrow('"height"');
  expect(await painted()).toBe(taller);
  await update(page, { legend: false });
  await nextFrame(page);
  expect(await rows(page)).toEqual([]);
  expect(await errors(page)).toEqual([]);
});

for (const deviceScaleFactor of [1, 2]) {
  test.describe(`zoomed out at a density of ${deviceScaleFactor}`, () => {
    test.use({ deviceScaleFactor });

    test('bars with the same volume have the same color, however narrow they are', async ({ page }) => {
      await open(page);
      const tones = await page.evaluate(async (options) => {
        const { mount, volume, colors, painted } = window.harness;
        const bars = Array.from({ length: 3000 }, (_, i) => ({
          time: Date.UTC(2026, 0, 1) + i * 60_000,
          open: 1,
          high: 1.02,
          low: 0.99,
          close: 1.01,
          volume: 100,
        }));
        const seen: Record<number, string[]> = {};
        for (const barWidth of [0.5, 0.7, 0.8, 0.9, 1.3]) {
          const { canvas } = mount({
            pages: [bars],
            width: 500,
            height: 200,
            theme: { ...colors, grid: '#000000' },
            chart: { interval: '1m', view: { barWidth }, modules: [volume(options)] },
          });
          while (!painted(canvas('base'))) {
            await new Promise(requestAnimationFrame);
          }
          const { height } = canvas('base');
          const { data } = canvas('base')
            .getContext('2d')!
            .getImageData(0, Math.round(height * 0.84), 300, 1);
          const pixels = Array.from({ length: 300 }, (_, x) => data.subarray(4 * x, 4 * x + 3).join());
          // Where bars leave room between them, the background is seen too.
          seen[barWidth] = [...new Set(pixels)].filter((tone) => tone !== '0,0,0');
        }
        return seen;
      }, BEHIND);
      const one = ['0,128,0'];
      expect(tones).toEqual({ 0.5: one, 0.7: one, 0.8: one, 0.9: one, 1.3: one });
    });
  });
}

test('the legend follows a language switch', async ({ page }) => {
  await mount(page, { bare: true });
  await page.evaluate(() => {
    const { harness } = window;
    const module = harness.volume();
    Object.assign(window, { module });
    window.chart.chart.update({ modules: [module] });
  });
  await expect.poll(() => rows(page)).toEqual([expect.stringMatching(/^Volume[\d.]+K$/)]);
  await page.evaluate(() => {
    const { harness } = window;
    const { module } = window as unknown as { module: ReturnType<typeof harness.volume> };
    window.chart.chart.update({ modules: [module, harness.language(harness.pl)] });
  });
  await expect.poll(() => rows(page)).toEqual([expect.stringMatching(/^Wolumen.+/)]);
  expect((await rows(page))[0]).not.toContain('K');
});

test.describe('at a density of 1.5', () => {
  test.use({ deviceScaleFactor: 1.5 });

  // Through the real chart: what a layer gets as `frame.bodyWidth` is what the candles are painted with.
  test('a rectangle as wide as frame.bodyWidth covers the same pixels as the body of its candle', async ({ page }) => {
    await open(page);
    const found = await page.evaluate(async () => {
      const { harness } = window;
      const bar = { time: Date.UTC(2026, 0, 1), open: 10, high: 30, low: 0, close: 20, volume: 1 };
      let middle = 0; // of the body
      const module = harness.study('own', {
        layer: {
          order: 'below',
          range: () => null,
          legend: () => null,
          draw(painter, { x, y, bodyWidth }) {
            middle = y(15);
            painter.rect(x(0) - bodyWidth / 2, 0, bodyWidth, 1000, '#ff00ff');
          },
        },
      });
      const theme = { ...harness.colors, grid: '#000000' };
      const { canvas } = harness.mount({
        theme,
        pages: [[bar]],
        chart: { candles: { hollow: false }, modules: [module] },
      });
      for (let i = 0; i < 5; i++) {
        await new Promise(requestAnimationFrame);
      }
      const context = canvas('base').getContext('2d')!;
      const columns = (y: number, color: string) => {
        const { data } = context.getImageData(0, Math.round(y * 1.5), context.canvas.width, 1);
        const found: number[] = [];
        for (let x = 0; x < data.length / 4; x++) {
          if (`${data[4 * x]},${data[4 * x + 1]},${data[4 * x + 2]}` === color) {
            found.push(x);
          }
        }
        return found;
      };
      return { body: columns(middle, '0,255,0'), left: columns(middle, '255,0,255'), column: columns(2, '255,0,255') };
    });
    expect(found.body.length).toBeGreaterThan(5);
    expect(found.column).toEqual(found.body);
    // The body hides all of it.
    expect(found.left).toEqual([]);
  });
});
