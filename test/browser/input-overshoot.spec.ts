// A drag past the end of the data is owed some distance. Nothing but that same drag may collect it.
import { expect, test, type Page } from '@playwright/test';
import { control } from './chart-setup.ts';
import { move, PLOT, ready, shown } from './input-setup.ts';
import { toucher } from './touch.ts';

test.use({ hasTouch: true });

/** Bars 2 px wide, and one finger that has dragged 460 px while the data ended after 248. */
async function overshoot(page: Page, browserName: string) {
  await ready(page);
  await control(page, 'zoomBy', PLOT.width, 0.25);
  const touch = await toucher(page, browserName);
  await touch('start', [0, 40, 200]);
  await touch('move', [0, 500, 200]);
  expect((await shown(page)).rightOffset).toBe(-119);
  await touch('start', [1, 600, 200]);
  return touch;
}

test('a second finger after an overshoot does not make the view jump', async ({ page, browserName }) => {
  const touch = await overshoot(page, browserName);
  await touch('move', [0, 498, 200]);
  await touch('move', [1, 602, 200]);
  const after = await shown(page);
  expect(after.barWidth).toBeCloseTo(2 * 1.04, 2);
  expect(Math.abs(after.rightOffset + 119)).toBeLessThan(10);
});

for (const [name, finger, x] of [
  ['first', 0, 450],
  ['second', 1, 650],
] as const) {
  test(`the ${name} finger pinches by its real distance after an overshoot, then pans`, async ({
    page,
    browserName,
  }) => {
    const touch = await overshoot(page, browserName);
    await touch('move', [finger, x, 200]);
    const zoomed = await shown(page);
    expect(zoomed.barWidth).toBeCloseTo(3, 2);
    const stays = finger === 0 ? ([1, 600] as const) : ([0, 500] as const);
    await touch('end', [finger, x, 200]);
    await touch('move', [stays[0], stays[1] - 30, 200]);
    expect((await shown(page)).rightOffset).toBeCloseTo(zoomed.rightOffset + 30 / zoomed.barWidth, 2);
  });
}

/** The mouse, held 208 px past the oldest bar. */
async function held(page: Page): Promise<void> {
  await ready(page);
  await move(page, 40, 200);
  await page.mouse.down();
  await move(page, 1240, 200, 5);
  expect((await shown(page)).rightOffset).toBe(-119);
}

const resets: [string, (page: Page) => Promise<void>][] = [
  [
    'a symbol update',
    async (page) => {
      await page.evaluate(() => {
        window.chart.feed.pages = [window.harness.generateBars(120, { step: 86_400_000 })];
        window.chart.chart.update({ symbol: 'MSFT' });
      });
      await expect(page.locator('[data-part=legend]')).toContainText('C');
    },
  ],
  ['End', (page) => page.keyboard.press('End')],
];

for (const [name, reset] of resets) {
  test(`${name} during a held drag voids what the drag was owed`, async ({ page }) => {
    await held(page);
    await reset(page);
    expect((await shown(page)).rightOffset).toBe(5);
    await move(page, 1241, 200);
    expect((await shown(page)).rightOffset).toBeCloseTo(5 - 1 / 8, 6);
    await page.mouse.up();
  });
}
