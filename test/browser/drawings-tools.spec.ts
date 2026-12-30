// Several tools: the menu that they stand in, and what each of them draws.
import { expect, test, type Page } from '@playwright/test';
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
      all.map((group) => [group.firstElementChild!.textContent, group.querySelectorAll('button').length]),
    );
  expect(groups).toEqual([
    ['Lines', 8],
    ['Fibonacci', 3],
    ['Shapes', 2],
    ['Patterns', 4],
    ['Positions and measure', 3],
    ['Notes', 2],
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
