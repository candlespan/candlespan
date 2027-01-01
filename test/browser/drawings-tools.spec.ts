// Several tools: the menu that they stand in, and what each of them draws.
import { expect, test, type Page } from '@playwright/test';
import type { Drawn } from '../../src/chart/pane-frame.ts';
import type { DrawingsApi } from '../../src/drawings.ts';
import { nextFrame } from './chart-setup.ts';
import { bar, lines, mountDrawings, state } from './drawings-setup.ts';
import { at, drag, layout, move } from './input-setup.ts';
import { errors } from './modules-setup.ts';

const menu = (page: Page) => page.getByRole('button', { name: /^Draw(:|$)/ });
const pick = async (page: Page, name: string) => {
  await menu(page).click();
  await page.getByRole('menuitemradio', { name }).click();
};
const click = async (page: Page, x: number, y: number) => page.mouse.click(...(await at(page, x, y)));

test('a tool out of the menu, and out of it again', async ({ page }) => {
  await mountDrawings(page, {}, true);
  await pick(page, 'Rectangle');
  await expect(page.getByRole('button', { name: 'Draw: Rectangle' })).toBeVisible();
  expect(await state(page)).toEqual({ tool: 'rectangle', points: 0 });
  await pick(page, 'Rectangle');
  expect(await state(page)).toEqual({ tool: null, points: 0 });
  await pick(page, 'Horizontal line');
  await page.keyboard.press('Escape');
  expect(await state(page)).toEqual({ tool: null, points: 0 });
  expect(await errors(page)).toEqual([]);
});

test('the menu has the groups as headings', async ({ page }) => {
  await mountDrawings(page, {}, true);
  await page.getByRole('button', { name: 'Draw', exact: true }).click();
  const menu = page.getByRole('menu', { name: 'Draw' });
  const groups = await menu
    .getByRole('group')
    .evaluateAll((all) =>
      all.map((group) => [group.firstElementChild!.textContent, group.querySelectorAll('[role=menuitemradio]').length]),
    );
  expect(groups).toEqual([
    ['Lines', 9],
    ['Fibonacci', 4],
    ['Shapes', 6],
    ['Patterns', 4],
    ['Positions and measure', 3],
    ['Notes', 5],
  ]);
  // Tools without a group get a line and no name.
  await page.keyboard.press('Escape');
  await page.evaluate(() => {
    const { drawingTools, drawings } = window.harness;
    const own = { ...drawingTools[0]!, id: 'acme/line', name: 'Own', group: undefined };
    window.chart.chart.update({
      modules: [drawings({ available: [...drawingTools.slice(0, 3), own], place: 'top' })],
    });
  });
  await page.getByRole('button', { name: 'Draw', exact: true }).click();
  await expect(menu.getByRole('separator')).toHaveCount(1);
  await expect(menu.getByRole('group')).toHaveCount(2);
  await expect(menu.getByRole('group').last()).toHaveText('Own');
});

test('a horizontal line with one click, and a drag anywhere on it moves it', async ({ page }) => {
  await mountDrawings(page, {}, true);
  await pick(page, 'Horizontal line');
  await click(page, 300, 200);
  await expect(bar(page)).toBeVisible();
  await drag(page, [600, 200], [500, 260]);
  const [{ ends } = { ends: [] }] = await lines(page);
  expect(ends).toEqual([[expect.closeTo(300, -1), expect.closeTo(260, -0.4)]]);
  // By its price, which is written over the end of the line. Left of that it is out of reach.
  const grab = async (x: number, to: number) => drag(page, [x, 249], [x, to]);
  const { width } = await layout(page);
  await grab(width - 20, 200);
  await grab(width - 120, 300);
  expect((await lines(page))[0]!.ends).toEqual([[expect.closeTo(300, -1), expect.closeTo(211, -0.6)]]);
  expect(await errors(page)).toEqual([]);
});

test('a drag in a rectangle moves the chart, one at its edge the rectangle', async ({ page }) => {
  await mountDrawings(page, {}, true);
  await pick(page, 'Rectangle');
  await drag(page, [300, 150], [500, 300]);
  const height = async () => (await lines(page))[0]!.ends.map(([, y]) => y);
  await drag(page, [400, 220], [360, 220]);
  const [{ ends } = { ends: [] }] = await lines(page);
  expect(ends[1]![0]).toBeLessThan(490);
  const before = await height();
  await drag(page, [360, before[0]!], [360, before[0]! + 30]);
  expect(await height()).toEqual(before.map((y) => expect.closeTo(y! + 30, -0.4)));
});

test('a corner of a rectangle that is no point of it', async ({ page }) => {
  await mountDrawings(page, {}, true);
  await pick(page, 'Rectangle');
  await drag(page, [300, 150], [500, 300]);
  const [[left, top], [right, bottom]] = (await lines(page))[0]!.ends as [[number, number], [number, number]];
  await drag(page, [right, top], [right + 40, top + 30]);
  expect((await lines(page))[0]!.ends).toEqual([
    [left, expect.closeTo(top + 30, -0.4)],
    [expect.closeTo(right + 40, -1), bottom],
  ]);
});

test('all tools, how they look', async ({ page }) => {
  await mountDrawings(page, {}, true);
  await page.evaluate(() => window.chart.setLook({ theme: 'light' }));
  await pick(page, 'Horizontal line');
  await click(page, 100, 395);
  await pick(page, 'Rectangle');
  await drag(page, [60, 180], [220, 300]);
  await pick(page, 'Fibonacci retracement');
  await drag(page, [330, 370], [520, 120]);
  await move(page, 700, 445);
  await nextFrame(page);
  await expect(page.locator('[aria-roledescription=chart]')).toHaveScreenshot('drawing-tools.png');
});

test('positions, patterns and the other tools with several points, how they look', async ({ page }) => {
  await mountDrawings(page, {}, true);
  await page.evaluate(() => window.chart.setLook({ theme: 'light' }));
  await nextFrame(page);
  await page.evaluate(() => {
    const { chart } = window.chart;
    const { drawings } = chart.modules as unknown as { drawings: DrawingsApi };
    const { bars, x, value } = (chart as unknown as { picture: { drawn: Drawn } }).picture.drawn.frames[0]!;
    const at = ([left, top]: readonly [number, number]) => ({
      time: bars.reduce((best, bar, i) => (Math.abs(x(i) - left) < Math.abs(x(bars.indexOf(best)) - left) ? bar : best))
        .time,
      price: value(top),
    });
    const draw = (tool: string, points: readonly (readonly [number, number])[], inputs = {}) =>
      drawings.add({ tool, points: points.map(at), inputs } as never);
    draw(
      'arrow',
      [
        [30, 140],
        [150, 60],
      ],
      { text: 'Up' },
    );
    draw('triangle', [
      [190, 140],
      [250, 50],
      [330, 120],
    ]);
    draw(
      'callout',
      [
        [380, 140],
        [440, 70],
      ],
      { text: 'Earnings' },
    );
    draw('pitchfork', [
      [560, 170],
      [600, 90],
      [640, 150],
    ]);
    draw('long-position', [
      [30, 240],
      [150, 190],
      [150, 270],
    ]);
    draw('short-position', [
      [200, 230],
      [320, 280],
      [320, 200],
    ]);
    draw(
      'fibonacci-extension',
      [
        [370, 290],
        [410, 250],
        [430, 275],
      ],
      { extend: 'none', levels: '0 1 1.618' },
    );
    draw('elliott-correction', [
      [560, 210],
      [600, 280],
      [640, 240],
      [700, 300],
    ]);
    draw('xabcd', [
      [30, 385],
      [70, 305],
      [110, 355],
      [140, 315],
      [180, 395],
    ]);
    draw('head-and-shoulders', [
      [210, 395],
      [240, 345],
      [260, 375],
      [300, 305],
      [340, 370],
      [360, 335],
      [390, 395],
    ]);
    draw('elliott-impulse', [
      [420, 395],
      [450, 355],
      [470, 375],
      [510, 315],
      [530, 340],
      [560, 305],
    ]);
    draw('horizontal-ray', [[590, 365]], { text: 'Level' });
    draw('ellipse', [
      [450, 90],
      [545, 180],
    ]);
    draw(
      'path',
      [
        [600, 400],
        [625, 380],
        [650, 400],
        [670, 380],
        [725, 395],
      ],
      { width: 3, style: 'dashed' },
    );
    drawings.select(null);
  });
  await move(page, 700, 445);
  await nextFrame(page);
  await expect(page.locator('[aria-roledescription=chart]')).toHaveScreenshot('drawing-patterns.png');
});
