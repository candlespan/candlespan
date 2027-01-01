// What is on screen must always belong together: candles, axes, tag and legend.
import { expect, test, type Page } from '@playwright/test';
import {
  colored,
  confirmLive,
  control,
  expectCandles,
  exposeContext,
  loseContext,
  mount,
  nextFrame,
} from './chart-setup.ts';

const candles = async (page: Page) => (await colored(page, '#00ff00')) + (await colored(page, '#ff0000'));
async function resize(page: Page, width: number): Promise<void> {
  await page.evaluate((width) => (window.chart.box.style.width = `${width}px`), width);
  await expect.poll(() => page.evaluate(() => window.chart.canvas('base').clientWidth)).toBe(width);
  await nextFrame(page);
}
const painted = (page: Page) =>
  page.evaluate(() =>
    (['base', 'overlay'] as const).map((layer) => window.harness.painted(window.chart.canvas(layer))),
  );

test('the legend follows the crosshair through a resize', async ({ page }) => {
  await mount(page);
  await expectCandles(page);
  await control(page, 'setCrosshair', { x: 300, y: 100 });
  await page.evaluate(() => (window.chart.box.style.width = '600px'));
  await expect.poll(() => page.evaluate(() => window.chart.canvas('base').clientWidth)).toBe(600);
  await nextFrame(page);
  const legend = page.locator('[data-part=legend]');
  const resized = await legend.textContent();
  await control(page, 'setCrosshair', { x: 300, y: 100 });
  expect(resized).toBe(await legend.textContent());
});

test('the candles are as new as the prices while the context is lost', async ({ page }) => {
  await exposeContext(page);
  await mount(page);
  await expectCandles(page);
  await confirmLive(page);
  await loseContext(page);
  const base = () => page.evaluate(() => window.chart.canvas('base').toDataURL());
  const before = await base();
  await page.evaluate(() => {
    window.chart.feed.emit({ time: Date.UTC(2027, 0, 1), open: 200, high: 210, low: 190, close: 205 });
  });
  await nextFrame(page);
  const next = await base();
  expect(next === before).toBe(false);
  await page.evaluate(() => {
    window.chart.feed.pages = [window.harness.generateBars(120, { step: 86_400_000, seed: 7 })];
    window.chart.chart.update({ symbol: 'MSFT' });
  });
  // Nothing of the old symbol stays while the next one loads.
  await nextFrame(page);
  await page.waitForFunction(() => window.chart.feed.handlers.length === 2);
  await nextFrame(page);
  await expectCandles(page);
  expect((await base()) === next).toBe(false);
  await expect(page.locator('[data-part=legend]')).toContainText('C');
});

test('switching a hidden chart leaves nothing of the old symbol', async ({ page }) => {
  await mount(page);
  await expectCandles(page);
  await page.evaluate(() => (window.chart.box.style.display = 'none'));
  await nextFrame(page);
  await page.evaluate(() => {
    window.chart.feed.pages = [new Promise(() => {})];
    window.chart.chart.update({ symbol: 'MSFT' });
  });
  expect(await painted(page)).toEqual([0, 0]);
});

test('a tick on a hidden chart leaves no older candles behind', async ({ page }) => {
  await mount(page);
  await expectCandles(page);
  await confirmLive(page);
  await page.evaluate(() => (window.chart.box.style.display = 'none'));
  await nextFrame(page);
  await page.evaluate(() => {
    const last = window.harness.generateBars(120, { step: 86_400_000 }).at(-1)!;
    window.chart.feed.emit({ ...last, close: last.close + 5, high: last.high + 5 });
  });
  await nextFrame(page);
  expect(await painted(page)).toEqual([0, 0]);
});

test('switching inside an animation frame leaves nothing of the old symbol in it', async ({ page }) => {
  await mount(page);
  await expectCandles(page);
  const left = await page.evaluate(
    () =>
      new Promise<number[]>((resolve) => {
        requestAnimationFrame(() => {
          window.chart.feed.pages = [new Promise(() => {})];
          window.chart.chart.update({ symbol: 'MSFT' });
          resolve((['base', 'overlay'] as const).map((layer) => window.harness.painted(window.chart.canvas(layer))));
        });
      }),
  );
  expect(left).toEqual([0, 0]);
});

test('a failed draw leaves no old price behind', async ({ page }) => {
  await page.addInitScript(() => {
    const original = CanvasRenderingContext2D.prototype.drawImage as (...args: unknown[]) => void;
    CanvasRenderingContext2D.prototype.drawImage = function (this: CanvasRenderingContext2D, ...args: unknown[]) {
      if ((window as unknown as { breakDraw?: boolean }).breakDraw) {
        throw new Error('boom');
      }
      original.apply(this, args);
    };
  });
  await mount(page);
  await expectCandles(page);
  const emit = async (day: number, broken: boolean) => {
    await page.evaluate(
      ({ day, broken }) => {
        Object.assign(window, { breakDraw: broken });
        window.chart.feed.emit({ time: Date.UTC(2027, 0, day), open: 200, high: 210, low: 190, close: 205 });
      },
      { day, broken },
    );
    await nextFrame(page);
  };
  await confirmLive(page);
  const errors = () => page.evaluate(() => window.chart.errors.map((error) => `${error.code} ${error.message}`));
  const message = page.locator('[data-part=message]');

  await emit(1, true);
  expect(await painted(page)).toEqual([0, 0]);
  await expect(page.locator('[data-part=legend]')).toHaveText('');
  await expect(message).toContainText('Cannot draw the chart');
  await expect(page.locator('[role=group]')).toHaveAttribute('aria-label', 'AAPL, 1D');
  // Focus asks for the current name, and there is no price to give.
  await page.locator('[role=group]').focus();
  await expect(page.locator('[role=group]')).toHaveAttribute('aria-label', 'AAPL, 1D');
  await page.locator('[role=group]').blur();
  await emit(2, true);
  expect(await errors()).toEqual(['render-failed Cannot draw the chart: boom']);

  await emit(3, false);
  await expectCandles(page);
  await expect(message.locator('> div')).toHaveText('');
});

// The price axis is wider for wide prices, and the clamp has to hold for the width that is finally drawn.
for (const [name, options] of [
  ['100', {}],
  ['1,100', { priceOffset: 1000 }],
  ['60,100', { priceOffset: 60_000 }],
  ['100 with a tick of 0.00001', { info: { tickSize: 0.00001 } }],
] as const) {
  test(`a resize keeps bars in view at prices around ${name}`, async ({ page }) => {
    await mount(page, options);
    await expectCandles(page);
    await control(page, 'panBy', -500, 0);
    await resize(page, 350);
    expect(await candles(page)).toBeGreaterThan(0);
  });
}

test('a container that is narrow for a moment keeps the right gap', async ({ page }) => {
  await mount(page);
  await expectCandles(page);
  await nextFrame(page);
  const picture = () => page.evaluate(() => window.chart.canvas('base').toDataURL());
  const before = await picture();
  for (const width of [400, 70, 0, 70, 400, 800]) {
    await resize(page, width);
  }
  expect(await picture()).toBe(before);
});

test('a chart that is shown again is drawn before the first paint', async ({ page }) => {
  await mount(page);
  await expectCandles(page);
  await page.evaluate(() => (window.chart.box.style.display = 'none'));
  await nextFrame(page);
  const pixels = await page.evaluate(
    () =>
      new Promise<number>((resolve) => {
        // Created after the chart's observer, so it runs after it, still before the paint.
        const observer = new ResizeObserver(([entry]) => {
          if (!entry!.contentRect.width) {
            return;
          }
          observer.disconnect();
          resolve(window.harness.painted(window.chart.canvas('base')));
        });
        observer.observe(window.chart.box);
        window.chart.box.style.display = '';
      }),
  );
  expect(pixels).toBeGreaterThan(0);
});

test('a symbol update removes the draw failure while still loading', async ({ page }) => {
  await page.addInitScript(() => {
    const original = CanvasRenderingContext2D.prototype.drawImage as (...args: unknown[]) => void;
    Object.assign(window, { breakDraw: true });
    CanvasRenderingContext2D.prototype.drawImage = function (this: CanvasRenderingContext2D, ...args: unknown[]) {
      if ((window as unknown as { breakDraw: boolean }).breakDraw) {
        throw new Error('boom');
      }
      original.apply(this, args);
    };
  });
  await mount(page, { pages: ['pending'] });
  const message = page.locator('[data-part=message]');
  await expect(message).toContainText('Cannot draw the chart');
  await page.evaluate(() => {
    Object.assign(window, { breakDraw: false });
    window.chart.feed.pages = [new Promise(() => {})];
    window.chart.chart.update({ symbol: 'MSFT' });
  });
  await nextFrame(page);
  await expect(message).toHaveText(/^Loading/);
});
