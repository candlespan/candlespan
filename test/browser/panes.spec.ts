import { expect, test, type Page } from '@playwright/test';
import type { FrameLayout } from '../../src/chart/frame-layout.ts';
import { nextFrame, recordTexts } from './chart-setup.ts';
import { layout, move, ready } from './input-setup.ts';

// Pixels are counted, and a pixel is a CSS pixel only at this density.
test.use({ deviceScaleFactor: 1 });

const CROSSHAIR = '#0000ff';

type Area = [x: number, y: number, width: number, height: number];

/** How many pixels of a rectangle have a color. */
const count = (page: Page, layer: 'base' | 'overlay', hex: string, area: Area) =>
  page.evaluate(
    ({ layer, hex, area: [x, y, width, height] }) => {
      const part = document.createElement('canvas');
      Object.assign(part, { width, height });
      part.getContext('2d')!.drawImage(window.chart.canvas(layer), -x, -y);
      return window.harness.count(part, hex);
    },
    { layer, hex, area },
  );

const errors = (page: Page) => page.evaluate(() => window.chart.errors.map((error) => error.message));

test('layers below and above the candles', async ({ page }) => {
  await ready(page, { chart: { candles: { hollow: false } } });
  const pixels = await page.evaluate(async () => {
    const { harness, chart } = window;
    const probes: { x: number; gap: number; y: number }[] = [];
    harness.setPanes(chart.chart, [
      {
        layers: [
          // Without an order it is above.
          { draw: (painter, { width }) => painter.rect(0, 0, width, 10, '#ffff00') },
          {
            order: 'below',
            draw(painter, { bars, from, to, width, height, x, y }) {
              painter.rect(0, 0, width, height, '#ff00ff');
              const best = bars.slice(from, to).reduce((a, b) => (b.close - b.open > a.close - a.open ? b : a));
              const center = x(bars.indexOf(best));
              const middle = Math.round(y((best.open + best.close) / 2));
              probes.push({ x: Math.round(center) + 1, gap: Math.round(center) + 4, y: middle });
            },
          },
          {
            order: 'above',
            draw: (painter, { width, height }) => painter.rect(0, height - 100, width, 200, '#00ffff'),
          },
        ],
      },
      {
        layers: [
          { draw: (painter, { width, height }) => painter.rect(-50, -50, width + 100, height + 100, '#ffffff') },
        ],
      },
    ]);
    await new Promise(requestAnimationFrame);
    await new Promise(requestAnimationFrame);
    const canvas = chart.canvas('base');
    const { panes, width, height } = (chart.chart as unknown as { picture: { layout: FrameLayout } }).picture.layout;
    const { x, gap, y } = probes.at(-1)!;
    const top = panes[1]!.top;
    return {
      body: harness.pixel(canvas, x, y),
      gap: harness.pixel(canvas, gap, y),
      above: [harness.pixel(canvas, x, 5), harness.pixel(canvas, gap, top - 1)],
      extra: [harness.pixel(canvas, 0, top), harness.pixel(canvas, width - 1, height - 1)],
      axes: [harness.pixel(canvas, width, top + 5), harness.pixel(canvas, 5, height)],
    };
  });
  const [magenta, black, white] = [
    [255, 0, 255, 255],
    [0, 0, 0, 255],
    [255, 255, 255, 255],
  ];
  expect(pixels).toEqual({
    body: [0, 255, 0, 255],
    gap: magenta,
    above: [
      [255, 255, 0, 255],
      [0, 255, 255, 255],
    ],
    extra: [white, white],
    axes: [black, black],
  });
});

test('the last-price line lies below every layer above the candles, so it covers no order', async ({ page }) => {
  await ready(page);
  await page.evaluate(() =>
    window.harness.setPanes(window.chart.chart, [
      { layers: [{ draw: (painter, { width, height }) => painter.rect(0, 0, width, height, '#00ffff') }] },
    ]),
  );
  await nextFrame(page);
  const { width, panes } = await layout(page);
  expect(await count(page, 'base', '#00ffff', [0, 0, width, panes[0]!.height])).toBe(width * panes[0]!.height);
});

test('panes lie below each other, with a line between them and their own labels', async ({ page }) => {
  await recordTexts(page);
  await ready(page, { extraPanes: 2 });
  const { width, height, panes } = await layout(page);
  expect(panes.map(({ top, height }) => [top, height])).toEqual([
    [0, 284],
    [284, 94],
    [378, 94],
  ]);
  expect(height).toBe(472);
  for (const { top } of panes.slice(1)) {
    expect(await count(page, 'overlay', '#404040', [0, top, 800, 1])).toBe(800);
  }
  expect(await count(page, 'overlay', '#404040', [0, 283, width, 1])).toBe(0);
  for (const { top, height } of panes) {
    // The line of the layer, and labels.
    if (top) {
      expect(await count(page, 'base', '#ffff00', [0, top, width, height])).toBeGreaterThan(width);
    }
    expect(await count(page, 'overlay', '#bdbdbd', [width + 1, top + 1, 799 - width, height - 1])).toBeGreaterThan(0);
  }
  const texts = await page.evaluate(() =>
    (window as unknown as { texts: { text: string }[] }).texts.map(({ text }) => text),
  );
  expect(texts.filter((text) => /^\d+\.\d{4}$/.test(text)).length).toBeGreaterThan(0);
  expect(await errors(page)).toEqual([]);
});

test('the crosshair: vertical in all panes, horizontal and tag only under the pointer', async ({ page }) => {
  await ready(page, { extraPanes: 2 });
  const { width, panes } = await layout(page);
  // Rows without the line at the top of a pane.
  const painted = (x: number, width: number) =>
    page.evaluate(
      ({ x, width, panes }) => {
        const context = window.chart.canvas('overlay').getContext('2d')!;
        return panes.map(({ top, height }) => {
          const { data } = context.getImageData(x, top + 1, width, height - 1);
          return data.filter((value, i) => i % 4 === 3 && value).length;
        });
      },
      { x, width, panes },
    );
  const tags = () =>
    Promise.all(
      panes.map(({ top, height }) => count(page, 'overlay', CROSSHAIR, [width + 1, top, 799 - width, height])),
    );
  expect([await painted(0, 200), await painted(280, 40), await tags()]).toEqual(Array(3).fill([0, 0, 0]));

  for (const [i, pane] of panes.entries()) {
    await move(page, 300, pane.top + 40);
    await nextFrame(page);
    for (const vertical of await painted(280, 40)) {
      expect(vertical).toBeGreaterThan(40);
    }
    for (const [j, horizontal] of (await painted(0, 200)).entries()) {
      if (i === j) {
        expect(horizontal).toBeGreaterThan(90);
      } else {
        expect(horizontal).toBe(0);
      }
    }
    for (const [j, tag] of (await tags()).entries()) {
      if (i === j) {
        expect(tag).toBeGreaterThan(100);
      } else {
        expect(tag).toBe(0);
      }
    }
  }
});

test('over a pane without values the crosshair has no horizontal line and no tag', async ({ page }) => {
  await ready(page);
  await page.evaluate(() => window.harness.setPanes(window.chart.chart, [{ layers: [] }, { layers: [] }]));
  await nextFrame(page);
  const { width, panes } = await layout(page);
  const { top, height } = panes[1]!;
  expect(panes[1]).toMatchObject({ range: null, ticks: [] });
  await move(page, 300, top + 40);
  await nextFrame(page);
  expect(await count(page, 'overlay', CROSSHAIR, [width + 1, top, 799 - width, height])).toBe(0);
  const [line, column] = await page.evaluate((top) => {
    const context = window.chart.canvas('overlay').getContext('2d')!;
    const painted = (x: number, y: number, width: number, height: number) =>
      context.getImageData(x, y, width, height).data.filter((value, i) => i % 4 === 3 && value).length;
    return [painted(0, top + 30, 200, 20), painted(280, top + 10, 40, 60)];
  }, top);
  expect(line).toBe(0);
  expect(column).toBeGreaterThan(20);
});

test('the tag under the pointer has the value of its pane, and the legend the bar', async ({ page }) => {
  await recordTexts(page);
  await ready(page);
  await page.evaluate(() =>
    window.harness.setPanes(window.chart.chart, [
      { layers: [] },
      { layers: [], range: { min: 0, max: 100 }, format: (value) => `${value.toFixed(1)} %` },
      { layers: [], range: { min: 0, max: 100 }, format: (value) => `${'x'.repeat(100)} ${value}` },
    ]),
  );
  await nextFrame(page);
  const { width, panes } = await layout(page);
  expect(width).toBe(400); // half of the chart, whatever a module writes
  const lastTag = async (y: number, pattern: string) => {
    await move(page, 100, y);
    await nextFrame(page);
    return page.evaluate((pattern) => {
      const { texts } = window as unknown as { texts: { text: string; x: number }[] };
      return texts.filter(({ text }) => new RegExp(pattern).test(text)).at(-1);
    }, pattern);
  };
  // Between the ticks at 40 and 60.
  expect(await lastTag(panes[1]!.top + 47, '^50.0 %$')).toBeDefined();
  const bars = await page.evaluate(() => window.harness.generateBars(120, { step: 86_400_000 }));
  const hovered = await page.locator('[data-part=legend]').textContent();
  expect(hovered).not.toContain(bars.at(-1)!.close.toFixed(2));
  expect(hovered).toMatch(/Close\s\d/);

  // Wider than the axis: the tag covers a part of the plot, so that no digit is cut.
  expect((await lastTag(panes[2]!.top + 47, '^x+ 50$'))!.x).toBeLessThan(400);
});

test('320 x 160 with four panes', async ({ page }) => {
  await ready(page, { width: 320, height: 160, extraPanes: 4 });
  const { width, height, panes } = await layout(page);
  expect(height).toBe(132);
  expect(panes.map((pane) => pane.height)).toEqual([68, 16, 16, 16, 16]);
  const candles = async (hex: string) => count(page, 'base', hex, [0, 0, width, 68]);
  expect((await candles('#00ff00')) + (await candles('#ff0000'))).toBeGreaterThan(200);
  // The tag of the last price.
  expect(await count(page, 'overlay', '#ffffff', [width + 1, 0, 319 - width, 68])).toBeGreaterThan(300);
  await move(page, 100, 125);
  await nextFrame(page);
  expect(await errors(page)).toEqual([]);
});

for (const failing of [false, true]) {
  const name = 'prices that wrap in a low and narrow chart are cut at the end of their pane';
  test(failing ? `${name}, and what is wrong can be read` : name, async ({ page }) => {
    await ready(page, { width: 150, height: 110 });
    await page.evaluate((failing) => {
      const { study, theme, colors } = window.harness;
      const failed = failing ? [theme({ ...colors, up: 'nope' })] : [];
      window.chart.chart.update({ modules: [study('main'), study('own', { own: true }), ...failed] });
      window.chart.feed.disconnect();
    }, failing);
    await nextFrame(page);
    const { panes } = await layout(page);
    const seen = await page.evaluate(async () => {
      const { box } = window.chart;
      const { top } = box.getBoundingClientRect();
      const parts = ['legend', 'legend-row', 'stale'].map((part) => box.querySelector(`[data-part=${part}]`)!);
      // Knows what the elements around them cut off.
      const entries = await new Promise<IntersectionObserverEntry[]>((resolve) => {
        const observer = new IntersectionObserver(resolve);
        for (const part of parts) {
          observer.observe(part);
        }
      });
      return entries.map(({ target, boundingClientRect, intersectionRect, intersectionRatio }) => ({
        text: target.textContent,
        visible: intersectionRatio,
        height: boundingClientRect.height,
        end: intersectionRect.bottom - top,
      }));
    });
    const [prices, ...messages] = seen;
    // Whole lines of 22 px: a digit cut in half can be read as another one. All of them would be 5.
    expect([0, 22, 44, 66]).toContain(prices!.height);
    expect(prices!.end).toBeLessThanOrEqual(panes[1]!.top);
    if (!failing) {
      return;
    }
    // Not live is what a trader has to know first.
    expect(messages).toMatchObject([
      { text: 'theme: error', visible: 1 },
      { text: 'Not live', visible: 1 },
    ]);
    for (const { end } of messages) {
      expect(end).toBeLessThanOrEqual(panes[1]!.top);
    }
  });
}
