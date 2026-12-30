// How the touches are made: see touch.ts.
import { expect, test } from '@playwright/test';
import { indexAt, PLOT, ready, shown } from './input-setup.ts';
import { tap, toucher } from './touch.ts';

test.use({ hasTouch: true });

test('one finger pans, and the browser keeps vertical swipes', async ({ page, browserName }) => {
  await ready(page);
  expect(await page.locator('[role=group]').evaluate((root) => getComputedStyle(root).touchAction)).toBe('pan-y');
  const touch = await toucher(page, browserName);
  const before = await shown(page);
  await touch('start', [0, 300, 200]);
  for (const x of [320, 360, 400]) await touch('move', [0, x, 200]);
  await touch('end', [0, 400, 200]);
  const after = await shown(page);
  expect(indexAt(after, 400)).toBeCloseTo(indexAt(before, 300), 1);
  expect(after.crosshair).toBeNull();
});

test('pinch zooms around the fingers, and the finger that stays pans without a jump', async ({ page, browserName }) => {
  await ready(page);
  const touch = await toucher(page, browserName);
  const before = await shown(page);
  await touch('start', [0, 300, 200]);
  await touch('start', [1, 400, 200]);
  await touch('move', [0, 250, 200]);
  await touch('move', [1, 450, 200]);
  const zoomed = await shown(page);
  expect(zoomed.barWidth).toBeCloseTo(16, 1);
  expect(indexAt(zoomed, 350)).toBeCloseTo(indexAt(before, 350), 0);

  await touch('end', [1, 450, 200]);
  expect((await shown(page)).rightOffset).toBe(zoomed.rightOffset);
  await touch('move', [0, 282, 200]);
  const panned = await shown(page);
  expect(panned.barWidth).toBe(zoomed.barWidth);
  expect(panned.rightOffset).toBeCloseTo(zoomed.rightOffset - 32 / zoomed.barWidth, 1);
  await touch('end', [0, 282, 200]);
  expect((await shown(page)).crosshair).toBeNull();
});

test('the finger that a pinch leaves on the price axis pans', async ({ page, browserName }) => {
  await ready(page);
  const touch = await toucher(page, browserName);
  const x = PLOT.width + 20;
  await touch('start', [0, 600, 200]);
  await touch('start', [1, x, 200]);
  await touch('end', [0, 600, 200]);
  await touch('move', [1, x - 80, 200]);
  await touch('end', [1, x - 80, 200]);
  const { manual, rightOffset, barWidth } = await shown(page);
  expect([manual, barWidth]).toEqual([null, 8]);
  expect(rightOffset).toBeCloseTo(5 + 80 / 8, 6);
});

test('two fingers that touch each other do not zoom', async ({ page, browserName }) => {
  await ready(page);
  const touch = await toucher(page, browserName);
  await touch('start', [0, 300, 200]);
  await touch('start', [1, 304, 200]);
  await touch('move', [1, 340, 200]);
  expect((await shown(page)).barWidth).toBe(8);
  // Once they are apart they do.
  await touch('move', [1, 380, 200]);
  expect((await shown(page)).barWidth).toBeCloseTo(16, 6);
  await touch('end', [1, 380, 200]);
  await touch('end', [0, 300, 200]);
});

test('a tap shows the crosshair and the next one hides it', async ({ page, browserName }) => {
  await ready(page);
  const touch = await toucher(page, browserName);
  await tap(touch, 300, 200);
  const first = (await shown(page)).crosshair!;
  expect(first.x).toBeCloseTo(300, 0);
  expect(first.y).toBeCloseTo(200, 0);
  // Apart, so that it is no double tap.
  await tap(touch, 500, 300);
  expect((await shown(page)).crosshair).toBeNull();

  // A symbol update clears the crosshair, so the next tap shows it again.
  await tap(touch, 300, 200);
  await page.evaluate(() => {
    window.chart.feed.pages = [window.harness.generateBars(120, { step: 86_400_000 })];
    window.chart.chart.update({ symbol: 'MSFT' });
  });
  await expect(page.locator('[data-part=legend]')).toContainText('C');
  await tap(touch, 400, 200);
  expect((await shown(page)).crosshair).not.toBeNull();
});

test('a cancelled touch ends the drag', async ({ page, browserName }) => {
  await ready(page);
  const touch = await toucher(page, browserName);
  await touch('start', [0, 300, 200]);
  await touch('move', [0, 350, 200]);
  const dragged = (await shown(page)).rightOffset;
  await touch('cancel', [0, 350, 200]);
  await touch('start', [1, 500, 200]);
  await touch('move', [1, 550, 200]);
  await touch('end', [1, 550, 200]);
  const after = await shown(page);
  expect(after.barWidth).toBe(8);
  expect(after.rightOffset).toBeCloseTo(dragged - 50 / 8, 6);
});

test('a pointercancel takes that finger out of a pinch', async ({ page, browserName }) => {
  await ready(page);
  await page.evaluate(() => {
    addEventListener('pointerdown', (event) => Object.assign(window, { first: event.pointerId }), {
      capture: true,
      once: true,
    });
  });
  const touch = await toucher(page, browserName);
  await touch('start', [0, 300, 200]);
  await touch('start', [1, 400, 200]);
  await page.evaluate(() => {
    const { first: pointerId } = window as unknown as { first: number };
    window.chart.canvas('overlay').dispatchEvent(new PointerEvent('pointercancel', { pointerId, bubbles: true }));
  });
  await touch('move', [1, 450, 200]);
  const after = await shown(page);
  expect(after.barWidth).toBe(8);
  expect(after.rightOffset).toBeCloseTo(5 - 50 / 8, 6);
});

test('a double tap on the price axis resets it', async ({ page, browserName }) => {
  test.skip(browserName !== 'chromium', 'synthetic PointerEvents make no dblclick');
  await ready(page);
  const touch = await toucher(page, browserName);
  const x = PLOT.width + 20;
  await touch('start', [0, x, 200]);
  await touch('move', [0, x, 260]);
  await touch('end', [0, x, 260]);
  expect((await shown(page)).manual).not.toBeNull();
  await tap(touch, x, 200);
  await tap(touch, x, 200);
  await expect.poll(async () => (await shown(page)).manual).toBeNull();
});
