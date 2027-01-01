// Layers and formats that change the chart while it is drawn.
import { expect, test, type Page } from '@playwright/test';
import type { ChartModule } from '../../src/module-types.ts';
import type { Bar } from '../../src/types.ts';
import { confirmLive, control, nextFrame } from './chart-setup.ts';
import { ready } from './input-setup.ts';

interface Seen {
  symbol: string; // in the legend
  candles: boolean;
  prices: number[]; // on the axis and in the row of the layer
  text: string; // everything outside the canvases
}

declare global {
  interface Window {
    seen: Seen[];
    act: (() => void) | null; // what the layer or format calls the next time, once
  }
}

const places = [
  ...(['update', 'history', 'range', 'draw', 'legend'] as const),
  ...(['format in the layout', 'format under the crosshair'] as const),
] as const;

/**
 * Keeps what the chart shows after each of its frames in window.seen, and lets a module call window.act in `place`.
 * The old prices are around 100.
 */
async function watchFrames(page: Page, place: (typeof places)[number]): Promise<void> {
  await page.addInitScript(() => {
    const { clearRect, fillText } = CanvasRenderingContext2D.prototype;
    const prices: number[] = [];
    Object.assign(window, { prices, seen: [], act: null });
    CanvasRenderingContext2D.prototype.clearRect = function (...args) {
      if (this.canvas.dataset.layer === 'overlay') {
        prices.length = 0;
      }
      clearRect.apply(this, args);
    };
    CanvasRenderingContext2D.prototype.fillText = function (text, ...args) {
      if (/^[\d,]+\.\d+$/.test(text)) {
        prices.push(Number(text.replaceAll(',', '')));
      }
      fillText.call(this, text, ...args);
    };
  });
  await ready(page);
  await page.evaluate((place) => {
    const { chart, harness } = window;
    const act = (here: string) => {
      if (here !== place) {
        return;
      }
      const call = window.act;
      window.act = null;
      call?.();
    };
    const { picture } = chart.chart as unknown as { picture: { layout: object | null; draw(): void } };
    let bars: readonly Bar[] = [];
    const layer = {
      get history() {
        act('history');
        return 0;
      },
      update(data: { bars: readonly Bar[] }) {
        ({ bars } = data);
        act('update');
      },
      range: () => (act('range'), null),
      draw: () => act('draw'),
      legend: harness.legendRows((index) => {
        act('legend');
        return { label: 'Close', values: [{ text: bars[index]!.close.toFixed(2), color: '#ffffff' }] };
      }),
    };
    const format = (value: number) => {
      act(picture.layout ? 'format under the crosshair' : 'format in the layout');
      return `${value} %`;
    };
    harness.setPanes(chart.chart, [{ layers: [layer] }, { layers: [], range: { min: 0, max: 1 }, format }]);
    const draw = picture.draw.bind(picture);
    picture.draw = () => {
      draw();
      if (!chart.box.children.length) {
        return; // destroyed
      }
      const row =
        chart.box.querySelector('[data-part=legend-row]')?.lastElementChild!.previousElementSibling!.textContent;
      window.seen.push({
        symbol: chart.box.textContent!.split(' ')[0]!,
        candles: harness.count(chart.canvas('base'), '#00ff00') > 0,
        prices: [...(window as unknown as { prices: number[] }).prices, ...(row ? [Number(row)] : [])],
        text: chart.box.textContent!,
      });
    };
  }, place);
  await nextFrame(page);
}

/** Draws once more, after which window.act was called. */
async function redraw(page: Page, place: (typeof places)[number]): Promise<void> {
  if (['format under the crosshair', 'legend'].includes(place)) {
    await control(page, 'setCrosshair', { x: 300, y: 100 });
  } else if (place === 'update') {
    await confirmLive(page).then(() => nextFrame(page));
  } else {
    await control(page, 'zoomBy', 300, 1.1);
  }
  expect(await page.evaluate(() => window.act)).toBeNull();
}

for (const place of places) {
  for (const change of ['symbol', 'interval'] as const) {
    test(`a new ${change} from ${place}: no frame has an old price`, async ({ page }) => {
      await watchFrames(page, place);
      await page.evaluate((change) => {
        const { chart, harness } = window;
        window.seen = [];
        window.act = () => {
          chart.feed.info = { ...chart.feed.info, name: 'NEW' };
          chart.feed.pages = [
            harness.generateBars(120, { step: 86_400_000 }).map(({ time, open, high, low, close }) => ({
              time,
              open: open + 1000,
              high: high + 1000,
              low: low + 1000,
              close: close + 1000,
            })),
          ];
          chart.chart.update(change === 'symbol' ? { symbol: 'NEW' } : { interval: '1h' });
        };
      }, change);
      await redraw(page, place);
      await expect(page.locator('[data-part=legend]')).toContainText('Close\u00a01');
      await nextFrame(page);

      const [first, ...later] = await page.evaluate(() => window.seen);
      // The frame in which it was called: empty, as after a change from outside.
      expect(first).toMatchObject({ candles: false, prices: [] });
      expect(first!.text).toContain('Loading');
      for (const frame of [first!, ...later]) {
        expect(frame.text).not.toContain('Cannot draw');
        expect(frame.candles).toBe(frame.prices.length > 0);
        expect(frame.prices.filter((price) => price < 1000)).toEqual([]);
      }
      // A new interval does not ask for the symbol again.
      expect(later.at(-1)).toMatchObject({ symbol: change === 'symbol' ? 'NEW' : 'AAPL', candles: true });
      expect(await page.evaluate(() => window.chart.errors.map(String))).toEqual([]);
    });
  }

  for (const change of ['a new datafeed', 'reload()'] as const) {
    test(`${change} from ${place}: the old picture stays until the new bars are there`, async ({ page }) => {
      await watchFrames(page, place);
      await page.evaluate((change) => {
        const { chart, harness } = window;
        window.seen = [];
        window.act = () => {
          const bars = harness.generateBars(120, { step: 86_400_000 }).map(({ time }) => ({
            time,
            open: 1000,
            high: 1001,
            low: 999,
            close: 1000,
          }));
          const pages = [new Promise<typeof bars>((resolve) => Object.assign(window, { answer: () => resolve(bars) }))];
          if (change === 'reload()') {
            chart.feed.pages = pages;
            chart.chart.reload();
          } else {
            chart.chart.update({ datafeed: Object.assign(new harness.FakeDatafeed(), { pages }) });
          }
        };
      }, change);
      await redraw(page, place);
      await nextFrame(page);
      const waiting = await page.evaluate(() => window.seen.splice(0));
      expect(waiting.length).toBeGreaterThan(1);
      for (const { candles, prices, text } of waiting) {
        expect([candles, prices.length > 5, text.includes('Not live')]).toEqual([true, true, true]);
        expect(Math.max(...prices)).toBeLessThan(200);
      }
      await page.evaluate(() => (window as unknown as { answer(): void }).answer());
      await expect(page.locator('[data-part=legend]')).toContainText('Close\u00a01');
      for (const { prices } of await page.evaluate(() => window.seen)) {
        expect(Math.min(...prices)).toBeGreaterThan(900);
      }
      expect(await page.evaluate(() => window.chart.errors.map(String))).toEqual([]);
    });
  }
}

for (const place of places) {
  test(`destroy() and then a throw from ${place} report nothing`, async ({ page }) => {
    const printed: string[] = [];
    page.on('console', (message) => message.type() === 'error' && printed.push(message.text()));
    await watchFrames(page, place);
    await page.evaluate(() => {
      window.act = () => {
        window.chart.chart.destroy();
        throw new Error('broken');
      };
    });
    await redraw(page, place);
    expect(await page.evaluate(() => [window.chart.errors.length, window.chart.box.children.length])).toEqual([0, 0]);
    expect(printed).toEqual([]);
  });
}

test('panes that change while they are laid out: the frame ends with the old ones, the next has the new', async ({
  page,
}) => {
  await ready(page);
  const result = await page.evaluate(async () => {
    const { chart } = window;
    const { picture } = chart.chart as unknown as { picture: { layout: { panes: unknown[] }; draw(): void } };
    const drawn: string[] = [];
    const layouts: number[] = [];
    const draw = picture.draw.bind(picture);
    picture.draw = () => {
      draw();
      layouts.push(picture.layout.panes.length);
    };
    const module: ChartModule = {
      name: 'test',
      attach({ main, addPane }) {
        const extra = addPane();
        extra.addLayer({ draw: () => void drawn.push('extra') });
        main.addLayer({ range: () => (extra.remove(), null), draw: () => void drawn.push('main') });
      },
    };
    // A legend that takes other room draws the same frame twice.
    chart.chart.update({ legend: false, modules: [module] });
    for (let i = 0; i < 4; i++) {
      await new Promise(requestAnimationFrame);
    }
    return { layouts, drawn, errors: chart.errors.map(String) };
  });
  // The pane that was taken back is empty: its layers are not called any more.
  expect(result).toEqual({ layouts: [2, 1], drawn: ['main', 'main'], errors: [] });
});
