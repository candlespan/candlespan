// The brush: one drag of a mouse or a finger is one line, exactly where it went.
import { expect, test, type Page } from '@playwright/test';
import type { Drawn } from '../../src/chart/pane-frame.ts';
import type { DrawingsApi } from '../../src/drawings.ts';
import { nextFrame } from './chart-setup.ts';
import { bar, mountDrawings, state } from './drawings-setup.ts';
import { giveFinger } from './finger-setup.ts';
import { view } from './hits-setup.ts';
import { at, move } from './input-setup.ts';
import { errors } from './modules-setup.ts';
import { toucher } from './touch.ts';

const start = async (page: Page) => {
  await page.getByRole('button', { name: /^Draw(:|$)/ }).click();
  await page.getByRole('menuitemradio', { name: 'Brush', exact: true }).click();
};

/** Where the points of the front drawing stand in the plot, in px. */
const places = async (page: Page) => {
  await nextFrame(page);
  return page.evaluate(() => {
    const { chart } = window.chart;
    const { now } = (chart.modules as unknown as { drawings: DrawingsApi }).drawings;
    const { drawn } = (chart as unknown as { picture: { drawn: Drawn } }).picture;
    const { bars, x, y } = drawn.frames[0]!;
    return (now.drawings[0]?.drawing.points ?? []).map(({ time, price, part = 0 }): [number, number] => [
      x(bars.findIndex((bar) => bar.time === time) + part),
      y(price),
    ]);
  });
};

/** A curl. */
const WAY = Array.from({ length: 40 }, (_, i): [number, number] => [
  Math.round(200 + 5 * i + 40 * Math.sin(i / 4)),
  Math.round(250 + 60 * Math.cos(i / 4)),
]);

const expectOnWay = async (page: Page) => {
  const found = await places(page);
  expect(found.length).toBeGreaterThan(10);
  expect(found.length).toBeLessThanOrEqual(WAY.length);
  for (const [x, y] of found) {
    expect(Math.min(...WAY.map(([left, top]) => Math.hypot(x - left, y - top)))).toBeLessThan(1);
  }
  const [first, last] = [found[0]!, found.at(-1)!];
  expect(Math.hypot(first[0] - WAY[0]![0], first[1] - WAY[0]![1])).toBeLessThan(1);
  expect(Math.hypot(last[0] - WAY.at(-1)![0], last[1] - WAY.at(-1)![1])).toBeLessThan(1);
};

test('a drag draws where the mouse goes, and the chart stands still', async ({ page }) => {
  await mountDrawings(page, {}, true, true);
  await start(page);
  const before = await view(page);
  await move(page, ...WAY[0]!);
  await page.mouse.down();
  for (const place of WAY.slice(1)) {
    await move(page, ...place);
  }
  expect(await state(page)).toEqual({ tool: 'brush', points: 0 });
  await expect(page.getByRole('button', { name: 'Finish', exact: true })).toHaveCount(0);
  await page.mouse.up();
  expect(await state(page)).toEqual({ tool: null, points: 0 });
  expect(await view(page)).toEqual(before);
  await expectOnWay(page);
  await expect(bar(page)).toBeVisible();

  // It moves as a whole: by the bars that fit, and up and down as far as the mouse.
  const from = await places(page);
  await move(page, ...WAY[20]!);
  await page.mouse.down();
  await move(page, WAY[20]![0], WAY[20]![1] + 33, 4);
  await page.mouse.up();
  const to = await places(page);
  expect(to.map(([x, y], i) => Math.hypot(x - from[i]![0], y - from[i]![1] - 33) < 0.1)).toEqual(from.map(() => true));
  await page.keyboard.press('ControlOrMeta+z');
  await page.keyboard.press('ControlOrMeta+z');
  expect(await places(page)).toEqual([]);
  expect(await errors(page)).toEqual([]);
});

test.describe('with a finger', () => {
  test.use({ hasTouch: true });
  test.beforeEach(({ page, browserName }) => giveFinger(page, browserName));

  test('it draws where it touches', async ({ page, browserName }) => {
    await mountDrawings(page, {}, true);
    await start(page);
    const touch = await toucher(page, browserName);
    const before = await view(page);
    await touch('start', [0, ...(await at(page, ...WAY[0]!))]);
    for (const place of WAY.slice(1)) {
      await touch('move', [0, ...(await at(page, ...place))]);
    }
    await nextFrame(page);
    await touch('end', [0, ...(await at(page, ...WAY.at(-1)!))]);
    expect(await state(page)).toEqual({ tool: null, points: 0 });
    expect(await view(page)).toEqual(before);
    await expectOnWay(page);
    expect(await errors(page)).toEqual([]);
  });
});
