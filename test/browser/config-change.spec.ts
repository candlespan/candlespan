// What the user has done to the view while the page changes an option: it stays, or it goes back to where it can be undone.
import { expect, test, type Page } from '@playwright/test';
import type { ChartOptions } from '../../src/types.ts';
import { colored, control, nextFrame } from './chart-setup.ts';
import { at, drag, move, PLOT, ready, shown } from './input-setup.ts';
import { errors, picture } from './modules-setup.ts';
import { tap, toucher } from './touch.ts';

test.use({ hasTouch: true });

const AXIS = PLOT.width + 20;
const root = (page: Page) => page.locator('[role=group]');
const update = async (page: Page, changes: Partial<ChartOptions>) => {
  await page.evaluate((changes) => window.chart.chart.update(changes), changes);
  await nextFrame(page);
};
const cursor = (page: Page) => root(page).evaluate((root) => root.style.cursor);

for (const [name, off] of Object.entries<Partial<ChartOptions>>({
  'priceAxis: false': { priceAxis: false },
  'input: false': { input: false },
  'priceAxis: false in input': { input: { priceAxis: false } },
})) {
  test(`${name}: prices scaled by hand fit the candles again, because nobody could do that any more`, async ({
    page,
  }) => {
    await ready(page, { chart: off });
    const automatic = (await shown(page)).range;
    await update(page, { priceAxis: undefined, input: undefined });
    await drag(page, [AXIS, 200], [AXIS, 100]);
    const scaled = await shown(page);
    expect(scaled.manual).not.toBeNull();
    // What has nothing to do with it leaves it alone.
    for (const other of [
      { grid: false },
      { priceAxis: { minWidth: 56 } },
      { input: { wheel: false } },
      { crosshair: false },
    ] as const) {
      await update(page, other);
      expect((await shown(page)).manual, JSON.stringify(other)).toEqual(scaled.manual);
    }
    await update(page, off);
    const { manual, range } = await shown(page);
    expect([manual, range]).toEqual([null, automatic]);
    await update(page, { priceAxis: undefined, input: undefined });
    expect((await shown(page)).manual).toBeNull();
  });
}

test('an axis that is turned off while it is dragged is not scaled any more, and is again once it is back', async ({
  page,
}) => {
  await ready(page, { chart: { priceAxis: false } });
  const automatic = (await shown(page)).range;
  await update(page, { priceAxis: undefined });
  await move(page, AXIS, 200);
  await page.mouse.down();
  await move(page, AXIS, 220);
  expect((await shown(page)).manual).not.toBeNull();
  await update(page, { priceAxis: false });
  await move(page, AXIS, 240);
  const { manual, range } = await shown(page);
  expect([manual, range]).toEqual([null, automatic]);
  await update(page, { priceAxis: undefined });
  await move(page, AXIS, 260);
  expect((await shown(page)).manual).not.toBeNull();
  await page.mouse.up();
});

test('a limit of the zoom leaves alone what is inside of it', async ({ page }) => {
  await ready(page);
  const zoomTo = async (barWidth: number) => {
    const now = (await shown(page)).barWidth;
    await control(page, 'zoomBy', 300, barWidth / now);
    expect((await shown(page)).barWidth).toBeCloseTo(barWidth, 6);
  };
  await zoomTo(40);
  const zoomed = await shown(page);
  await update(page, { view: { minBarWidth: 10 } });
  expect(await shown(page)).toEqual(zoomed);
  await update(page, { view: { minBarWidth: 4 } });
  expect(await shown(page)).toEqual(zoomed);
  await update(page, { view: { maxBarWidth: 30 } });
  expect((await shown(page)).barWidth).toBe(30);
  await update(page, { view: undefined });
  expect((await shown(page)).barWidth).toBe(30);
});

test('a chart that starts with a limit above the usual bar width keeps its zoom when the limit is loosened', async ({
  page,
}) => {
  await ready(page, { chart: { view: { minBarWidth: 10 } } });
  expect((await shown(page)).barWidth).toBe(10);
  await control(page, 'zoomBy', 300, 3);
  const zoomed = await shown(page);
  await update(page, { view: { minBarWidth: 4 } });
  expect(await shown(page)).toEqual(zoomed);
});

test('a crosshair that changes while the chart is dragged does not stop it', async ({ page }) => {
  await ready(page);
  // As a page that hides its crosshair during a drag.
  await page.evaluate(() => {
    const { chart, box } = window.chart;
    box.addEventListener('pointerdown', () => chart.update({ crosshair: false }));
    box.addEventListener('pointerup', () => chart.update({ crosshair: undefined }));
  });
  await move(page, 300, 200);
  await page.mouse.down();
  await move(page, 340, 200);
  await update(page, { crosshair: { labels: false } });
  await move(page, 380, 200);
  await update(page, { crosshair: false });
  await move(page, 420, 200);
  expect((await shown(page)).rightOffset).toBeCloseTo(5 - 120 / 8, 6);
  await page.mouse.up();
  expect(await cursor(page)).toBe('crosshair');
});

test('while the crosshair is off, moves draw nothing and a tap is not kept for later', async ({
  page,
  browserName,
}) => {
  await ready(page);
  await nextFrame(page);
  const before = await picture(page);
  await update(page, { crosshair: false });
  await page.evaluate(() => {
    const overlay = window.chart.canvas('overlay');
    const { clearRect } = CanvasRenderingContext2D.prototype;
    Object.assign(window, { draws: 0 });
    CanvasRenderingContext2D.prototype.clearRect = function (...area) {
      if (this.canvas === overlay) {
        (window as unknown as { draws: number }).draws++;
      }
      clearRect.apply(this, area);
    };
  });
  const draws = () => page.evaluate(() => (window as unknown as { draws: number }).draws);
  for (let i = 0; i < 20; i++) {
    await move(page, 300 + i, 200);
  }
  await nextFrame(page);
  expect(await draws()).toBe(0);
  await move(page, 300, 700);
  await tap(await toucher(page, browserName), 300, 200);
  await nextFrame(page);
  expect(await draws()).toBe(0);
  await update(page, { crosshair: undefined });
  expect(await draws()).toBeGreaterThan(0);
  expect((await shown(page)).crosshair).toBeNull();
  expect(await picture(page)).toBe(before);
});

test('input without priceAxis over the axis: a pinch on the trackpad zooms the bars, and the wheel stays with the page', async ({
  page,
}) => {
  await ready(page, { chart: { input: { priceAxis: false } } });
  const turn = async (ctrlKey: boolean) => {
    const [clientX, clientY] = await at(page, AXIS, 200);
    const kept = await page.evaluate(
      (init) => {
        const event = new WheelEvent('wheel', { bubbles: true, cancelable: true, deltaY: -20, ...init });
        return !window.chart.canvas('overlay').dispatchEvent(event);
      },
      { clientX, clientY, ctrlKey },
    );
    const { barWidth, manual } = await shown(page);
    return { kept, isZoomed: barWidth > 8, manual };
  };
  expect(await turn(false)).toEqual({ kept: false, isZoomed: false, manual: null });
  // The browser would zoom the whole page.
  expect(await turn(true)).toEqual({ kept: true, isZoomed: true, manual: null });
});

test('a swipe over a chart that cannot be drawn scrolls the page', async ({ page, browserName }) => {
  test.skip(browserName !== 'chromium', 'synthetic PointerEvents scroll nothing');
  await ready(page);
  await page.evaluate(() => {
    document.body.style.height = '3000px';
    const format = () => {
      throw new Error('boom');
    };
    window.chart.chart.update({ priceAxis: { format } });
  });
  await nextFrame(page);
  expect(await errors(page)).toHaveLength(1);
  expect(await colored(page, '#00ff00')).toBe(0);
  const touch = await toucher(page, browserName);
  await touch('start', [0, 300, 300]);
  for (let y = 280; y >= 100; y -= 20) {
    await touch('move', [0, 300, y]);
  }
  await touch('end', [0, 300, 100]);
  await expect.poll(() => page.evaluate(() => scrollY)).toBeGreaterThan(50);
});
