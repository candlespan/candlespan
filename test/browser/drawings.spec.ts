// A trader draws a trend line, moves it and deletes it. What cannot depend on a browser is in test/unit/drawings.
import { expect, test, type Page } from '@playwright/test';
import { nextFrame } from './chart-setup.ts';
import { bar, button, lines, mountDrawings, state } from './drawings-setup.ts';
import { giveFinger } from './finger-setup.ts';
import { view } from './hits-setup.ts';
import { at, drag, move, shown } from './input-setup.ts';
import { errors } from './modules-setup.ts';
import { tap, toucher } from './touch.ts';

const click = async (page: Page, x: number, y: number) => page.mouse.click(...(await at(page, x, y)));

/** Within a bar and a tick of these places: a point is on a bar. */
const near = (...ends: [number, number][]) => ends.map(([x, y]) => [expect.closeTo(x, -1), expect.closeTo(y, -0.4)]);

test('two clicks draw a line, a drag moves it, a drag at its end moves that end, Delete removes it', async ({
  page,
}) => {
  await mountDrawings(page);
  const before = await view(page);
  const { range } = await shown(page);
  await button(page).click();
  await expect(button(page)).toHaveAttribute('aria-pressed', 'true');
  await click(page, 300, 300);
  expect(await state(page)).toEqual({ tool: 'trend-line', points: 1 });
  await move(page, 400, 250, 3);
  await click(page, 500, 200);
  await expect(button(page)).toHaveAttribute('aria-pressed', 'false');
  expect(await lines(page)).toEqual([{ ends: near([300, 300], [500, 200]), selected: true }]);
  await expect(bar(page)).toBeVisible();

  await drag(page, [400, 250], [360, 290]);
  expect(await lines(page)).toEqual([{ ends: near([260, 340], [460, 240]), selected: true }]);
  const [{ ends } = { ends: [] }] = await lines(page);
  await drag(page, ends[1] as [number, number], [600, 100]);
  expect(await lines(page)).toEqual([{ ends: near([260, 340], [600, 100]), selected: true }]);
  // Neither the chart nor its price range has moved.
  expect([await view(page), (await shown(page)).range]).toEqual([before, range]);

  await page.keyboard.press('Delete');
  expect(await lines(page)).toEqual([]);
  await expect(bar(page)).toHaveCount(0);
  expect(await errors(page)).toEqual([]);
});

test('press, drag and release draw a line, and the button at it deletes it', async ({ page }) => {
  await mountDrawings(page);
  await button(page).click();
  await drag(page, [300, 300], [500, 200]);
  expect(await lines(page)).toEqual([{ ends: near([300, 300], [500, 200]), selected: true }]);
  await click(page, 600, 400);
  expect(await lines(page)).toMatchObject([{ selected: false }]);
  await expect(bar(page)).toHaveCount(0);
  await click(page, 400, 250);
  await bar(page).getByRole('button', { name: 'Delete' }).click();
  expect(await lines(page)).toEqual([]);
});

test('Escape ends the tool, and the next click draws nothing', async ({ page }) => {
  await mountDrawings(page);
  await button(page).click();
  await click(page, 300, 300);
  await page.keyboard.press('Escape');
  await expect(button(page)).toHaveAttribute('aria-pressed', 'false');
  await click(page, 500, 200);
  expect([await state(page), await lines(page)]).toEqual([{ tool: null, points: 0 }, []]);
});

test('a tool stays on while the bars of another interval load, and draws on them', async ({ page }) => {
  await mountDrawings(page, { chart: { interval: '1h' } });
  await button(page).click();
  await move(page, 300, 300);
  await page.evaluate(() => {
    const { chart, feed } = window.chart;
    let come = () => {};
    const bars = feed.getBars({}, new AbortController().signal);
    feed.pages = [new Promise((resolve) => (come = () => resolve(bars)))];
    Object.assign(window, { come });
    chart.update({ interval: '1D' });
  });
  await nextFrame(page);
  await nextFrame(page);
  expect([await errors(page), await state(page)]).toEqual([[], { tool: 'trend-line', points: 0 }]);
  await page.evaluate(() => (window as unknown as { come(): void }).come());
  await shown(page);
  await click(page, 300, 300);
  await click(page, 500, 200);
  expect(await lines(page)).toHaveLength(1);
});

test('a selected line, how it looks', async ({ page }) => {
  await mountDrawings(page);
  await page.evaluate(() => window.chart.setLook({ theme: 'light' }));
  await button(page).click();
  await drag(page, [300, 300], [500, 120]);
  await move(page, 700, 450);
  await nextFrame(page);
  await expect(page.locator('[aria-roledescription=chart]')).toHaveScreenshot('trend-line.png');
});

test('a trader is told of a line that starts before all bars', async ({ page }) => {
  await mountDrawings(page);
  const note = page.locator('[data-part=drawings-missing]');
  await expect(note).toBeHidden();
  await page.evaluate(() => {
    const { chart } = window.chart;
    const { bars } = (chart as unknown as { picture: { drawn: import('../../src/chart/pane-frame.ts').Drawn } }).picture
      .drawn.frames[0]!;
    const { drawings } = chart.modules as unknown as { drawings: import('../../src/drawings.ts').DrawingsApi };
    drawings.add({
      tool: 'trend-line',
      points: [
        { time: 0, price: 100 },
        { time: bars.at(-20)!.time, price: 101 },
      ],
    });
  });
  await expect(note).toHaveText('Drawings that start earlier: 1');
  await expect(note).toBeVisible();
});

test.describe('with a finger', () => {
  test.use({ hasTouch: true, viewport: { width: 390, height: 700 } });
  test.beforeEach(({ page, browserName }) => giveFinger(page, browserName));

  test('two taps draw a line, a slide between them aims and leaves the chart alone, a finger moves the line', async ({
    page,
    browserName,
  }) => {
    await mountDrawings(page, { width: 390, height: 500 });
    const touch = await toucher(page, browserName);
    const swipe = async (from: [number, number], to: [number, number]) => {
      await touch('start', [0, ...from]);
      for (const share of [0.25, 0.5, 0.75, 1]) {
        await touch('move', [0, from[0] + (to[0] - from[0]) * share, from[1] + (to[1] - from[1]) * share]);
      }
      await nextFrame(page);
      await touch('end', [0, ...to]);
      await nextFrame(page);
    };
    const box = (await button(page).boundingBox())!;
    await page.touchscreen.tap(box.x + box.width / 2, box.y + box.height / 2);
    await tap(touch, 100, 300);
    expect(await state(page)).toEqual({ tool: 'trend-line', points: 1 });
    const before = await view(page);
    // The crosshair begins at the first point and goes as far as the finger, wherever that is.
    await swipe([60, 400], [240, 300]);
    expect([await view(page), await state(page)]).toEqual([before, { tool: 'trend-line', points: 1 }]);
    await tap(touch, 30, 100);
    const [first, last] = (await lines(page))[0]!.ends as [[number, number], [number, number]];
    expect([first, last]).toEqual(near([100, 300], [280, 200]));

    const middle: [number, number] = [(first[0] + last[0]) / 2, (first[1] + last[1]) / 2];
    await swipe(middle, [middle[0] - 40, middle[1] + 40]);
    expect(await lines(page)).toEqual([
      { ends: near([first[0] - 40, first[1] + 40], [last[0] - 40, last[1] + 40]), selected: true },
    ]);
    expect(await view(page)).toEqual(before);
    // Sooner it would be the second tap of a double tap for the last point, which was here.
    await page.waitForTimeout(600);
    await bar(page).getByRole('button', { name: 'Delete' }).tap();
    expect(await lines(page)).toEqual([]);
  });
});

test('the page fixes the drawings in the middle of a line: it ends there, and they go on once they are free', async ({
  page,
}) => {
  await mountDrawings(page);
  const fix = (fixed: string[]) => page.evaluate((fixed) => window.chart.chart.update({ fixed }), fixed);
  await button(page).click();
  await click(page, 300, 300);
  await fix(['drawings.all']);
  await expect(button(page)).toBeHidden();
  await click(page, 500, 200);
  await fix([]);
  expect([await lines(page), await state(page), await errors(page)]).toEqual([[], { tool: null, points: 0 }, []]);
  await button(page).click();
  await drag(page, [300, 300], [500, 200]);
  expect(await lines(page)).toHaveLength(1);
});
