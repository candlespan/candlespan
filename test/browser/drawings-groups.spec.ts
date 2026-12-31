// The groups in the bar beside the chart: one button for each, and a narrow arrow that opens the list of its tools.
import { expect, test, type Page } from '@playwright/test';
import type { DrawingsApi } from '../../src/drawings.ts';
import { addDrawings, state } from './drawings-setup.ts';
import { at, ready } from './input-setup.ts';
import { errors } from './modules-setup.ts';

const bar = (page: Page) => page.getByRole('toolbar', { name: 'Drawing tools' });
const tool = (page: Page, name: string) => bar(page).getByRole('button', { name, exact: true });
const list = (page: Page) => page.getByRole('menu');
const item = (page: Page, name: string) => list(page).getByRole('menuitemradio', { name, exact: true });
const mount = async (page: Page) => {
  await ready(page);
  await addDrawings(page, true, true, 'left');
};
const boxOf = async (place: ReturnType<typeof bar>) => {
  const { x, y, width, height } = (await place.boundingBox())!;
  return { left: x, top: y, right: x + width, bottom: y + height, width, height };
};

test('a pick in the list turns the tool on, and then the button of the group is that tool', async ({ page }) => {
  await mount(page);
  await expect(tool(page, 'Triangle')).toHaveCount(0);
  await tool(page, 'Shapes').click();
  await expect(tool(page, 'Shapes')).toHaveAttribute('aria-expanded', 'true');
  await expect(list(page).getByRole('menuitemradio')).toHaveText([
    'Rectangle',
    'Triangle',
    'Ellipse',
    'Time range',
    'Path',
    'Curve',
    'Brush',
  ]);
  await item(page, 'Triangle').click();
  await expect(list(page)).toHaveCount(0);
  expect((await state(page)).tool).toBe('triangle');
  await expect(tool(page, 'Triangle')).toHaveAttribute('aria-pressed', 'true');
  await expect(tool(page, 'Rectangle')).toHaveCount(0);
  // The button is off and on, as one of a single tool is.
  await tool(page, 'Triangle').click();
  expect((await state(page)).tool).toBeNull();
  await expect(tool(page, 'Triangle')).toHaveAttribute('aria-pressed', 'false');
  await tool(page, 'Triangle').click();
  expect((await state(page)).tool).toBe('triangle');
  await tool(page, 'Shapes').click();
  await expect(item(page, 'Triangle')).toHaveAttribute('aria-checked', 'true');
  // A pick of the one that is on leaves it on, with the points that are set.
  await page.keyboard.press('Escape');
  await page.mouse.click(...(await at(page, 400, 200)));
  await tool(page, 'Shapes').click();
  await item(page, 'Triangle').click();
  expect(await state(page)).toMatchObject({ tool: 'triangle', points: 1 });
  expect(await errors(page)).toEqual([]);
});

test('a tool that is picked with a key, or from code, is on the button of its group too', async ({ page }) => {
  await mount(page);
  await page.locator('[aria-roledescription=chart]').focus();
  await page.keyboard.press('Alt+KeyV');
  await expect(tool(page, 'Vertical line')).toHaveAttribute('aria-pressed', 'true');
  await expect(tool(page, 'Trend line')).toHaveCount(0);
  const change = (what: 'use' | 'update') =>
    page.evaluate((what) => {
      const { drawings } = window.chart.chart.modules as unknown as { drawings: DrawingsApi };
      const { drawingTools } = window.harness;
      if (what === 'use') {
        drawings.use('arrow');
      } else {
        drawings.update({
          available: drawingTools.filter(({ id, group }) => id !== 'arrow' && (id === 'text' || group !== 'Notes')),
        });
      }
    }, what);
  await change('use');
  await expect(tool(page, 'Arrow')).toHaveAttribute('aria-pressed', 'true');
  // Without that tool the group shows its first one, and what is left of another group is a button of its own.
  await change('update');
  await expect(tool(page, 'Trend line')).toBeVisible();
  await expect(tool(page, 'Arrow')).toHaveCount(0);
  await expect(tool(page, 'Text')).toBeVisible();
  await expect(tool(page, 'Notes')).toHaveCount(0);
  expect(await errors(page)).toEqual([]);
});

test('with the keys: down the buttons, to the right into a list, and Escape back to the button', async ({ page }) => {
  await mount(page);
  await tool(page, 'Trend line').focus();
  await page.keyboard.press('ArrowDown');
  await expect(tool(page, 'Fibonacci retracement')).toBeFocused();
  await page.keyboard.press('ArrowRight');
  await expect(item(page, 'Fibonacci retracement')).toBeFocused();
  await page.keyboard.press('ArrowDown');
  await expect(item(page, 'Fibonacci extension')).toBeFocused();
  await page.keyboard.press('Escape');
  await expect(list(page)).toHaveCount(0);
  await expect(tool(page, 'Fibonacci retracement')).toBeFocused();
  // No list belongs to this one.
  await tool(page, 'Keep the tool on').focus();
  await page.keyboard.press('ArrowRight');
  await expect(list(page)).toHaveCount(0);
  await expect(tool(page, 'Keep the tool on')).toBeFocused();
  expect(await errors(page)).toEqual([]);
});

const star = (page: Page, name: string) =>
  list(page).getByRole('menuitemcheckbox', { name: `Favorite, ${name}`, exact: true });
const names = (page: Page) =>
  bar(page)
    .getByRole('button')
    .evaluateAll((all) => all.map((each) => each.getAttribute('aria-label')));

test('a tool with a star has a button of its own at the top, once the list is closed', async ({ page }) => {
  await mount(page);
  const before = await names(page);
  expect(before.slice(0, 2)).toEqual(['Trend line', 'Lines']);
  await tool(page, 'Lines').click();
  await star(page, 'Trend line').click();
  await star(page, 'Vertical line').click();
  await expect(star(page, 'Vertical line')).toHaveAttribute('aria-checked', 'true');
  // Nothing has moved below the pointer.
  expect(await names(page)).toEqual(before);
  await page.keyboard.press('Escape');
  await expect(list(page)).toHaveCount(0);
  // The button of the group is another one now, so no tool is there twice.
  await expect
    .poll(async () => (await names(page)).slice(0, 4))
    .toEqual(['Trend line', 'Vertical line', 'Horizontal line', 'Lines']);
  await tool(page, 'Vertical line').click();
  expect((await state(page)).tool).toBe('vertical-line');
  await expect(tool(page, 'Vertical line')).toHaveAttribute('aria-pressed', 'true');
  await expect(tool(page, 'Horizontal line')).toHaveAttribute('aria-pressed', 'false');
  // It goes as it came.
  await tool(page, 'Lines').click();
  await star(page, 'Trend line').click();
  await star(page, 'Vertical line').click();
  await page.keyboard.press('Escape');
  await expect.poll(async () => (await names(page)).length).toBe(before.length);
  expect(await errors(page)).toEqual([]);
});

test('after a star the next press in the bar meets its button, also when the list closes with it', async ({ page }) => {
  await mount(page);
  const keep = tool(page, 'Keep the tool on');
  await tool(page, 'Lines').click();
  await star(page, 'Ray').click();
  const { left, top } = await boxOf(keep);
  await page.mouse.move(left + 10, top + 10);
  await page.mouse.down();
  await page.evaluate(() => new Promise(requestAnimationFrame));
  await page.mouse.up();
  await expect(keep).toHaveAttribute('aria-pressed', 'true');
  await expect(list(page)).toHaveCount(0);
  await expect.poll(async () => (await names(page))[0]).toBe('Ray');
  // A click without a press, as of a screen reader: never two lists at once.
  await tool(page, 'Lines').dispatchEvent('click');
  await tool(page, 'Shapes').dispatchEvent('click');
  await expect(list(page)).toHaveCount(1);
  await expect(tool(page, 'Lines')).toHaveAttribute('aria-expanded', 'false');
  expect(await errors(page)).toEqual([]);
});

test('in the menu of a narrow chart those with a star stand at the top, from the next time on', async ({ page }) => {
  await mount(page);
  await page.evaluate(() => (window.chart.box.style.width = '500px'));
  const draw = page.getByRole('button', { name: 'Draw', exact: true });
  await draw.click();
  await star(page, 'Brush').click();
  await star(page, 'Measure').click();
  await expect(list(page).getByRole('group', { name: 'Favorites' })).toHaveCount(0);
  await page.keyboard.press('Escape');
  await draw.click();
  const favorites = list(page).getByRole('group', { name: 'Favorites' });
  await expect(favorites.getByRole('menuitemradio')).toHaveText(['Brush', 'Measure']);
  await expect(item(page, 'Brush')).toHaveCount(1);
  await item(page, 'Brush').click();
  expect((await state(page)).tool).toBe('brush');
  expect(await errors(page)).toEqual([]);
});

test('what closes a list: its arrow, another button, another arrow, the chart, and the fold', async ({ page }) => {
  await mount(page);
  const lines = tool(page, 'Lines');
  await lines.click();
  await lines.click();
  await expect(list(page)).toHaveCount(0);
  // The arrow keys go on from there.
  await expect(tool(page, 'Trend line')).toBeFocused();
  await lines.click();
  await tool(page, 'Keep the tool on').click();
  await expect(list(page)).toHaveCount(0);
  await lines.click();
  await tool(page, 'Notes').click();
  await expect(list(page).getByRole('menuitemradio')).toHaveText([
    'Text',
    'Callout',
    'Price label',
    'Arrow up',
    'Arrow down',
  ]);
  await page.mouse.click(...(await at(page, 400, 200)));
  await expect(list(page)).toHaveCount(0);
  await lines.click();
  await tool(page, 'Hide the drawing tools').click();
  await expect(list(page)).toHaveCount(0);
  await expect(bar(page).getByRole('button')).toHaveCount(1);
  await tool(page, 'Show the drawing tools').click();
  await expect(lines).toHaveAttribute('aria-expanded', 'false');
  expect(await errors(page)).toEqual([]);
});

test('each list lies in the chart, over the plot, also on a low one whose bar has to scroll', async ({ page }) => {
  await mount(page);
  for (const height of [500, 260]) {
    await page.evaluate((height) => (window.chart.box.style.height = `${height}px`), height);
    await expect.poll(async () => (await boxOf(bar(page))).height).toBeLessThan(height + 1);
    const chart = await boxOf(page.locator('[aria-roledescription=chart]'));
    const { right } = await boxOf(bar(page));
    for (const name of ['Lines', 'Notes']) {
      await tool(page, name).click();
      const [arrow, shown] = [await boxOf(tool(page, name)), await boxOf(list(page))];
      expect(shown.top).toBeGreaterThanOrEqual(chart.top);
      expect(shown.bottom).toBeLessThanOrEqual(chart.bottom);
      expect(shown.left).toBeGreaterThanOrEqual(right);
      // Beside its arrow, as far as there is room.
      expect(shown.top).toBeLessThanOrEqual(arrow.bottom);
      expect(shown.bottom).toBeGreaterThanOrEqual(arrow.top);
      // Nothing covers it.
      const items = list(page).getByRole('menuitemradio');
      await items.last().click();
      await expect(list(page)).toHaveCount(0);
      expect((await state(page)).tool).toBe(name === 'Lines' ? 'cyclic-lines' : 'arrow-down');
    }
  }
  expect(await errors(page)).toEqual([]);
});

test('an open list stays in the chart when that gets lower, and when the list gets longer', async ({ page }) => {
  await mount(page);
  const chart = page.locator('[aria-roledescription=chart]');
  const beyond = async () => (await boxOf(list(page))).bottom - (await boxOf(chart)).bottom;
  await tool(page, 'Notes').click();
  await page.evaluate(() => (window.chart.box.style.height = '180px'));
  await expect.poll(async () => (await boxOf(chart)).height).toBeLessThan(181);
  await expect.poll(beyond).toBeLessThanOrEqual(0);
  await page.evaluate(() => {
    const { drawings } = window.chart.chart.modules as unknown as { drawings: DrawingsApi };
    const { drawingTools } = window.harness;
    const text = drawingTools.find(({ id }) => id === 'text')!;
    const more = [1, 2, 3].map((i) => ({ ...text, id: `acme/${i}`, name: `Note ${i}` }));
    window.chart.box.style.height = '300px';
    drawings.update({ available: [...drawingTools, ...more] });
  });
  await expect(list(page).getByRole('menuitemradio')).toHaveCount(8);
  await expect.poll(async () => (await boxOf(chart)).height).toBeGreaterThan(290);
  await expect.poll(beyond).toBeLessThanOrEqual(0);
  expect(await errors(page)).toEqual([]);
});

test('there is no room for the bar any more while a list is open', async ({ page }) => {
  await mount(page);
  await tool(page, 'Lines').click();
  const resize = (width: number) => page.evaluate((width) => (window.chart.box.style.width = `${width}px`), width);
  await resize(500);
  await page.getByRole('button', { name: 'Draw', exact: true }).click();
  await expect(list(page).getByRole('group', { name: 'Fibonacci' })).toBeVisible();
  await page.keyboard.press('Escape');
  await resize(800);
  await expect(tool(page, 'Lines')).toBeVisible();
  await expect(list(page)).toHaveCount(0);
  expect(await errors(page)).toEqual([]);
});

test('how the bar and a list look', async ({ page }) => {
  await mount(page);
  await page.evaluate(() => window.chart.setLook({ theme: 'light' }));
  await tool(page, 'Rectangle').click();
  await tool(page, 'Positions and measure').click();
  await expect(item(page, 'Long position')).toBeFocused();
  // Its first moments are transparent.
  await expect.poll(() => list(page).evaluate((menu) => menu.getAnimations().length)).toBe(0);
  const { left, top, height } = await boxOf(bar(page));
  await expect(page).toHaveScreenshot('drawing-groups.png', { clip: { x: left, y: top, width: 340, height } });
});

test.describe('with a finger', () => {
  test.use({ hasTouch: true });

  test('the arrow is wide enough, and beside the button', async ({ page }) => {
    await mount(page);
    const [button, arrow] = [await boxOf(tool(page, 'Trend line')), await boxOf(tool(page, 'Lines'))];
    expect([button.width, button.height, arrow.height]).toEqual([44, 44, 44]);
    expect(arrow.width).toBeGreaterThanOrEqual(24);
    expect(arrow.left).toBeGreaterThanOrEqual(button.right);
    expect(arrow.right).toBeLessThanOrEqual((await boxOf(bar(page))).right);
    await tool(page, 'Lines').tap();
    await item(page, 'Horizontal ray').tap();
    expect((await state(page)).tool).toBe('horizontal-ray');
    expect(await errors(page)).toEqual([]);
  });
});
