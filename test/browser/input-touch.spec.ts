// How the touches are made: see touch.ts.
import { expect, test, type Page } from '@playwright/test';
import { control } from './chart-setup.ts';
import { resize } from './finger-setup.ts';
import { indexAt, PLOT, ready, shown } from './input-setup.ts';
import { tap, toucher } from './touch.ts';

test.use({ hasTouch: true });

test('one finger pans, and the browser keeps vertical swipes', async ({ page, browserName }) => {
  await ready(page);
  expect(await page.locator('[role=group]').evaluate((root) => getComputedStyle(root).touchAction)).toBe('pan-y');
  const touch = await toucher(page, browserName);
  const before = await shown(page);
  await touch('start', [0, 300, 200]);
  for (const x of [320, 360, 400]) {
    await touch('move', [0, x, 200]);
  }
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

for (const [name, x, y, width, height] of [
  ['turned', 600, 200, 380, 500],
  ['made lower', 300, 400, 800, 300],
] as const) {
  test(`the first tap after the chart was ${name} shows the crosshair`, async ({ page, browserName }) => {
    await ready(page);
    const touch = await toucher(page, browserName);
    await tap(touch, x, y);
    expect((await shown(page)).crosshair).not.toBeNull();
    // The place of that tap is outside of the plot now.
    await resize(page, width, height);
    await tap(touch, 150, 150);
    const { crosshair } = await shown(page);
    expect(crosshair!.x).toBeCloseTo(150, 0);
    expect(crosshair!.y).toBeCloseTo(150, 0);
    await tap(touch, 250, 200);
    expect((await shown(page)).crosshair).toBeNull();
  });
}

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

/** The time at the right edge and the prices, which both move with a pan once the price axis was scaled by hand. */
async function places(page: Page) {
  const { rightOffset, manual } = await shown(page);
  return { rightOffset, min: manual!.min, max: manual!.max };
}

async function expectPlaces(page: Page, wanted: Awaited<ReturnType<typeof places>>): Promise<void> {
  const now = await places(page);
  expect(now.rightOffset).toBeCloseTo(wanted.rightOffset, 6);
  expect(now.min).toBeCloseTo(wanted.min, 6);
  expect(now.max).toBeCloseTo(wanted.max, 6);
}

for (const [name, aside] of [
  ['straight', 0],
  ['slanted', 0.25],
] as const) {
  test(`a ${name} swipe that scrolls the page leaves the chart as it was`, async ({ page, browserName }) => {
    test.skip(browserName !== 'chromium', 'synthetic PointerEvents do not scroll');
    await ready(page);
    await page.evaluate(() => void (document.body.style.minHeight = '3000px'));
    await control(page, 'scalePrice', 0.5);
    const before = await places(page);
    const touch = await toucher(page, browserName);
    await touch('start', [0, 300, 380]);
    for (let way = 3; way <= 60; way += 3) {
      await touch('move', [0, 300 + way * aside, 380 - way]);
    }
    await touch('end', [0, 300 + 60 * aside, 320]);
    expect(await page.evaluate(() => scrollY)).toBeGreaterThan(0);
    await expectPlaces(page, before);
  });
}

/** Chromium takes a real finger that goes up or down before a test can. These events are the same in every browser. */
const syntheticToucher = (page: Page) => toucher(page, 'synthetic');

test('a cancelled swipe up or down is taken back, also at the end of the data', async ({ page }) => {
  await ready(page);
  await control(page, 'scalePrice', 0.5);
  const touch = await syntheticToucher(page);
  const swipe = async () => {
    const before = await places(page);
    await touch('start', [0, 300, 200]);
    await touch('move', [0, 304, 190]);
    await touch('move', [0, 308, 170]);
    expect((await places(page)).min).not.toBeCloseTo(before.min, 2);
    await touch('cancel', [0, 308, 170]);
    await expectPlaces(page, before);
  };
  await swipe();
  // At the oldest bar the time stops, so there is nothing of it to take back.
  await control(page, 'panBy', 5000, 0);
  await swipe();
});

test('a cancelled swipe at the lowest prices of a logarithm, where the prices stop, is taken back', async ({
  page,
}) => {
  await ready(page);
  await page.evaluate(() => window.chart.chart.update({ modules: [window.harness.logScale()] }));
  await control(page, 'scalePrice', 3);
  await control(page, 'panBy', 0, -100_000);
  const before = await places(page);
  const touch = await syntheticToucher(page);
  await touch('start', [0, 300, 200]);
  await touch('move', [0, 304, 190]);
  await touch('move', [0, 308, 170]);
  await touch('cancel', [0, 308, 170]);
  await expectPlaces(page, before);
});

test('a cancelled swipe leaves prices that fit again by now', async ({ page }) => {
  await ready(page);
  await control(page, 'scalePrice', 0.5);
  const touch = await syntheticToucher(page);
  await touch('start', [0, 300, 200]);
  await touch('move', [0, 304, 170]);
  await control(page, 'resetPrice');
  await touch('cancel', [0, 304, 170]);
  expect((await shown(page)).manual).toBeNull();
});

test('a cancelled drag aside keeps the prices too, also past the end of the data', async ({ page }) => {
  await ready(page);
  await control(page, 'scalePrice', 0.5);
  await control(page, 'panBy', 5000, 0);
  const touch = await syntheticToucher(page);
  await touch('start', [0, 300, 200]);
  await touch('move', [0, 350, 180]);
  const dragged = await places(page);
  await touch('cancel', [0, 350, 180]);
  await expectPlaces(page, dragged);
});

test('a cancelled swipe takes nothing back once something else has moved the chart', async ({ page }) => {
  await ready(page);
  await control(page, 'scalePrice', 0.5);
  const touch = await syntheticToucher(page);
  await touch('start', [0, 300, 200]);
  await touch('move', [0, 310, 170]);
  await control(page, 'toLatest');
  const latest = await places(page);
  await touch('cancel', [0, 310, 170]);
  await expectPlaces(page, latest);

  // What came before that is not taken back by a finger that goes on either.
  await touch('start', [1, 300, 200]);
  await touch('move', [1, 310, 170]);
  await control(page, 'toLatest');
  const between = await places(page);
  await touch('move', [1, 312, 160]);
  await touch('cancel', [1, 312, 160]);
  await expectPlaces(page, between);
});

test('a cancelled swipe after a pinch takes back only its own way', async ({ page }) => {
  await ready(page);
  await control(page, 'scalePrice', 0.5);
  const touch = await syntheticToucher(page);
  await touch('start', [0, 300, 200]);
  await touch('move', [0, 340, 260]);
  await touch('start', [1, 440, 260]);
  await touch('move', [1, 480, 260]);
  await touch('end', [1, 480, 260]);
  const pinched = await places(page);
  await touch('move', [0, 344, 230]);
  expect((await places(page)).min).not.toBeCloseTo(pinched.min, 2);
  await touch('cancel', [0, 344, 230]);
  await expectPlaces(page, pinched);
});

test('a finger that is cancelled before it moves takes back nothing of the drag before', async ({ page }) => {
  await ready(page);
  await control(page, 'scalePrice', 0.5);
  const touch = await syntheticToucher(page);
  await touch('start', [0, 300, 200]);
  await touch('move', [0, 300, 260]);
  await touch('end', [0, 300, 260]);
  const dragged = await places(page);
  await touch('start', [1, 300, 200]);
  await touch('cancel', [1, 300, 200]);
  await expectPlaces(page, dragged);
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
