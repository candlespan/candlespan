// What the chart does to the page around it.
import { expect, test } from '@playwright/test';
import { nextFrame } from './chart-setup.ts';
import { at, move, PLOT, ready, shown } from './input-setup.ts';
import { toucher } from './touch.ts';

test.use({ hasTouch: true });

test('the host still sees mousedown, and Retry keeps its default', async ({ page }) => {
  await ready(page);
  // Whether each mousedown that reached the host had its default prevented.
  const record = () =>
    page.evaluate(() => {
      const seen: boolean[] = [];
      Object.assign(window, { seen });
      document.addEventListener('mousedown', (event) => seen.push(event.defaultPrevented));
    });
  const seen = () => page.evaluate(() => (window as unknown as { seen: boolean[] }).seen);
  await record();
  await page.mouse.click(...(await at(page, 300, 200)));
  expect(await seen()).toEqual([true]);
  await expect(page.locator('[role=group]')).toBeFocused();

  await page.evaluate(() => {
    window.chart.chart.destroy();
    window.chart = window.harness.mount({ unknownSymbol: true });
  });
  await page.getByRole('button', { name: 'Retry' }).click();
  expect(await seen()).toEqual([true, false]);
});

// Dashboards let their widgets be dragged around: the chart inside one must not take the widget along.
test('a drag on the chart does not drag a draggable ancestor', async ({ page }) => {
  await ready(page);
  await page.evaluate(() => {
    Object.assign(window, { drags: 0 });
    window.chart.box.draggable = true;
    window.chart.box.addEventListener('dragstart', () => (window as unknown as { drags: number }).drags++);
  });
  await move(page, 300, 200);
  await page.mouse.down();
  await move(page, 400, 200, 5);
  await page.mouse.up();
  expect(await page.evaluate(() => (window as unknown as { drags: number }).drags)).toBe(0);
  expect((await shown(page)).rightOffset).toBeCloseTo(5 - 100 / 8, 6);
});

test('a pen press focuses the chart', async ({ page }) => {
  await ready(page);
  await page.evaluate(() => {
    const init = { pointerType: 'pen', isPrimary: true, button: 0, pointerId: 7, bubbles: true };
    window.chart.canvas('overlay').dispatchEvent(new PointerEvent('pointerdown', init));
  });
  await expect(page.locator('[role=group]')).toBeFocused();
});

test('a tap leaves no highlight', async ({ page, browserName }) => {
  test.skip(browserName === 'firefox', 'no such property');
  await ready(page);
  const color = await page
    .locator('[role=group]')
    .evaluate((root) => getComputedStyle(root).getPropertyValue('-webkit-tap-highlight-color'));
  expect(color).toBe('rgba(0, 0, 0, 0)');
});

test('a vertical swipe scales on the price axis and scrolls the page on the plot', async ({ page, browserName }) => {
  test.skip(browserName !== 'chromium', 'synthetic PointerEvents scroll nothing');
  await ready(page);
  await page.evaluate(() => (document.body.style.height = '3000px'));
  const touch = await toucher(page, browserName);
  const swipe = async (x: number) => {
    await touch('start', [0, x, 300]);
    for (let y = 280; y >= 100; y -= 20) {
      await touch('move', [0, x, y]);
    }
    await touch('end', [0, x, 100]);
    await nextFrame(page);
  };
  const { range } = await shown(page);
  await swipe(PLOT.width + 20);
  expect(await page.evaluate(() => scrollY)).toBe(0);
  const manual = (await shown(page)).manual!;
  // The whole 200 px arrived.
  expect((manual.max - manual.min) / (range.max - range.min)).toBeCloseTo(Math.exp(-200 / 200), 2);

  await swipe(300);
  await expect.poll(() => page.evaluate(() => scrollY)).toBeGreaterThan(0);
});
