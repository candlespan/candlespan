// The edges of the gestures: what must not happen, and what must not get lost.
import { expect, test, type Page } from '@playwright/test';
import { control, nextFrame } from './chart-setup.ts';
import { at, move, PLOT, ready, shown } from './input-setup.ts';
import { tap, toucher } from './touch.ts';

test.use({ hasTouch: true });

/** A synthetic pointer event on the chart, for what a real pointer cannot be made to do. */
async function pointer(page: Page, type: string, x: number, y: number, init: PointerEventInit = {}): Promise<void> {
  const [clientX, clientY] = await at(page, x, y);
  await page.evaluate(
    ({ type, init }) => {
      const all = { bubbles: true, cancelable: true, pointerId: 50, button: 0, buttons: 1, isPrimary: true, ...init };
      window.chart.canvas('overlay').dispatchEvent(new PointerEvent(type, all as PointerEventInit));
    },
    { type, init: { clientX, clientY, ...init } as object },
  );
}

test('a drag goes on and ends outside the chart', async ({ page }) => {
  await ready(page);
  await move(page, 700, 300);
  await page.mouse.down();
  await move(page, 900, 600, 4);
  expect((await shown(page)).rightOffset).toBeCloseTo(5 - 200 / 8, 6);
  await page.mouse.up();
  await move(page, 700, 300, 4);
  expect((await shown(page)).rightOffset).toBeCloseTo(5 - 200 / 8, 6);
});

test('a lost finger does not turn the next touch into a pinch', async ({ page }) => {
  await ready(page);
  const touch = { pointerType: 'touch' };
  await pointer(page, 'pointerdown', 300, 200, { ...touch, pointerId: 60 });
  await pointer(page, 'pointerdown', 500, 200, { ...touch, pointerId: 61 });
  await pointer(page, 'pointermove', 550, 200, { ...touch, pointerId: 61 });
  const after = await shown(page);
  expect(after.barWidth).toBe(8);
  expect(after.rightOffset).toBeCloseTo(5 - 50 / 8, 6);
});

test('a long press does not end a touch', async ({ page, browserName }) => {
  await ready(page);
  const touch = await toucher(page, browserName);
  await touch('start', [0, 300, 200]);
  await page.evaluate(() => {
    const event = new PointerEvent('contextmenu', { pointerType: 'touch', bubbles: true, cancelable: true });
    window.chart.canvas('overlay').dispatchEvent(event);
  });
  await touch('move', [0, 350, 200]);
  expect((await shown(page)).rightOffset).toBeCloseTo(5 - 50 / 8, 6);
  await touch('end', [0, 350, 200]);
});

test('the way back from the end of the data brings the bar back under the pointer', async ({ page }) => {
  await ready(page);
  await control(page, 'zoomBy', PLOT.width, 0.25);
  const before = (await shown(page)).rightOffset;
  await move(page, 40, 200);
  await page.mouse.down();
  await move(page, 1220, 200, 5);
  expect((await shown(page)).rightOffset).toBe(-119);
  await move(page, 40, 200, 5);
  expect((await shown(page)).rightOffset).toBeCloseTo(before, 6);
  await page.mouse.up();
});

test('history that arrives during a drag brings the bar back under the pointer', async ({ page }) => {
  await ready(page);
  await page.evaluate(() => {
    const { feed } = window.chart;
    const bars = window.harness.generateBars(120, { step: 86_400_000 });
    const older = bars.map((bar) => ({ ...bar, time: bar.time - 120 * 86_400_000 }));
    const getBars = feed.getBars.bind(feed);
    feed.pages = [bars];
    feed.getBars = (request, signal) =>
      request.before === undefined
        ? getBars(request, signal)
        : new Promise((resolve) => Object.assign(window, { arrive: () => resolve(older) }));
    window.chart.chart.update({ symbol: 'MSFT' });
  });
  await page.waitForFunction(() => 'arrive' in window);
  await move(page, 40, 200);
  await page.mouse.down();
  await move(page, 1140, 200, 5);
  expect((await shown(page)).rightOffset).toBe(-119);
  await page.evaluate(() => (window as unknown as { arrive(): void }).arrive());
  await nextFrame(page);
  await move(page, 1142, 200);
  expect((await shown(page)).rightOffset).toBeCloseTo(5 - 1102 / 8, 6);
  await page.mouse.up();
});

test('a mouse whose release got lost stops dragging', async ({ page }) => {
  await ready(page);
  const mouse = { pointerType: 'mouse' };
  await pointer(page, 'pointerdown', 300, 200, mouse);
  await pointer(page, 'pointermove', 350, 200, mouse);
  await pointer(page, 'pointermove', 400, 200, { ...mouse, buttons: 0 });
  await pointer(page, 'pointermove', 450, 200, mouse);
  expect((await shown(page)).rightOffset).toBeCloseTo(5 - 50 / 8, 6);
});

test('a third finger does nothing', async ({ page, browserName }) => {
  await ready(page);
  const touch = await toucher(page, browserName);
  await touch('start', [0, 200, 200]);
  await touch('start', [1, 400, 200]);
  await touch('start', [2, 500, 300]);
  await touch('move', [2, 600, 300]);
  const after = await shown(page);
  expect([after.barWidth, after.rightOffset]).toEqual([8, 5]);
});

test('a tap on an axis shows no crosshair', async ({ page, browserName }) => {
  await ready(page);
  const touch = await toucher(page, browserName);
  await tap(touch, PLOT.width + 20, 200);
  expect((await shown(page)).crosshair).toBeNull();
  await tap(touch, 300, PLOT.height + 10);
  expect((await shown(page)).crosshair).toBeNull();
});

test('a press that moves less than 5 px is no drag', async ({ page }) => {
  await ready(page);
  await move(page, 300, 200);
  await page.mouse.down();
  await move(page, 304, 200);
  await page.mouse.up();
  expect((await shown(page)).rightOffset).toBe(5);
});

test('a release outside the chart hides the crosshair', async ({ page }) => {
  await ready(page);
  const mouse = { pointerType: 'mouse' };
  await pointer(page, 'pointerdown', 300, 200, mouse);
  await pointer(page, 'pointermove', 350, 200, mouse);
  await pointer(page, 'pointerup', 900, 600, mouse);
  expect((await shown(page)).crosshair).toBeNull();
});
