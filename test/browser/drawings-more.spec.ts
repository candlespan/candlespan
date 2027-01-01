// The channel, the vertical line, measuring and words on the chart.
import { expect, test, type Page } from '@playwright/test';
import type { DrawingsApi } from '../../src/drawings.ts';
import { choiceIn, choose } from './choose.ts';
import { bar, button, fromMenu, inputs, lines, mountDrawings, state } from './drawings-setup.ts';
import { at, drag, move } from './input-setup.ts';
import { errors } from './modules-setup.ts';

const pick = async (page: Page, name: string) => {
  await page.getByRole('button', { name: /^Draw(:|$)/ }).click();
  await page.getByRole('menuitemradio', { name, exact: true }).click();
};
const click = async (page: Page, x: number, y: number) => page.mouse.click(...(await at(page, x, y)));
const form = (page: Page) => page.locator('[data-part=drawing-form]');

test('a channel: three clicks, and its third point makes it wider', async ({ page }) => {
  await mountDrawings(page, {}, true);
  await pick(page, 'Channel');
  await click(page, 300, 300);
  await click(page, 500, 200);
  expect(await state(page)).toEqual({ tool: 'channel', points: 2 });
  await move(page, 450, 280);
  await click(page, 500, 260);
  expect(await state(page)).toEqual({ tool: null, points: 0 });
  // Sooner it would be the second click of a double click.
  await page.waitForTimeout(600);
  await drag(page, [500, 260], [500, 330]);
  const [{ ends } = { ends: [] }] = await lines(page);
  expect(ends.map(([, y]) => y)).toEqual([300, 200, 330].map((y) => expect.closeTo(y, -1)));
  expect(await errors(page)).toEqual([]);
});

test('words: a click opens the settings, and what is typed stands on the chart at once', async ({ page }) => {
  await mountDrawings(page, {}, true);
  await pick(page, 'Text');
  await click(page, 300, 200);
  await expect(form(page).getByRole('textbox', { name: 'Text' })).toBeFocused();
  await page.keyboard.type('Breakout');
  expect(await inputs(page)).toMatchObject({ text: 'Breakout', size: '14' });
  await page.keyboard.press('Escape');
  await expect(form(page)).toHaveCount(0);
  await expect(bar(page).getByRole('button', { name: /^Size/ })).toBeVisible();
  // It is grabbed at its letters.
  await drag(page, [330, 200], [430, 260]);
  const [{ ends } = { ends: [] }] = await lines(page);
  expect(ends).toEqual([[expect.closeTo(400, -1), expect.closeTo(260, -1)]]);
  expect(await errors(page)).toEqual([]);
});

const TYPED = 'Breakout? Alt';
for (const clicks of [1, 2]) {
  test(`what is typed right after ${clicks === 1 ? 'the click' : 'a double click'} that places words is on the chart`, async ({
    page,
  }) => {
    await mountDrawings(page, {}, true);
    await pick(page, 'Text');
    const [x, y] = await at(page, 300, 200);
    // Nothing is waited for: not a frame, and not the time for the second click of a double click.
    await page.mouse.click(x, y, { clickCount: clicks });
    await page.keyboard.type(TYPED);
    expect(await inputs(page)).toMatchObject({ text: TYPED });
    expect(await lines(page)).toHaveLength(1);
    expect(await state(page)).toEqual({ tool: null, points: 0 });
    expect(await errors(page)).toEqual([]);
  });
}

test.describe('with a finger', () => {
  test.use({ hasTouch: true });

  test('the tap that places words presses nothing in the settings that open under it', async ({ page }) => {
    await mountDrawings(page, {}, true);
    const place = async (x: number, y: number) => {
      await pick(page, 'Text');
      await page.touchscreen.tap(x, y);
      await expect(form(page)).toBeVisible();
    };
    await place(...(await at(page, 400, 250)));
    // A panel gets its place with the next frame. Until then it is far beside the page.
    await expect(form(page)).toBeInViewport();
    const box = (await form(page).getByRole('button', { name: 'Close' }).boundingBox())!;
    await form(page).getByRole('button', { name: 'Close' }).tap();
    await expect(form(page)).toHaveCount(0);
    await place(box.x + box.width / 2, box.y + box.height / 2);
    await page.waitForTimeout(600);
    await expect(form(page)).toBeVisible();
    await form(page).getByRole('button', { name: 'Close' }).tap();
    await expect(form(page)).toHaveCount(0);
    expect(await errors(page)).toEqual([]);
  });
});

test('"Show from", "Show up to" and "Use as default" at the end of the settings', async ({ page }) => {
  await mountDrawings(page, {}, true);
  await pick(page, 'Horizontal line');
  await click(page, 300, 200);
  await bar(page)
    .getByRole('button', { name: /^Line width/ })
    .click();
  await page.getByRole('menuitemradio', { name: '4 px' }).click();
  await fromMenu(page, 'Settings');
  await choose(choiceIn(form(page), 'Show up to'), '1h');
  // No interval is from 1D and up to 1h.
  await choose(choiceIn(form(page), 'Show from'), '1D');
  await expect(choiceIn(form(page), 'Show up to')).toContainText('1D');
  await choose(choiceIn(form(page), 'Show up to'), '1h');
  await expect(choiceIn(form(page), 'Show from')).toContainText('1h');
  await form(page).getByRole('button', { name: 'Use as default' }).click();
  await expect(form(page).getByRole('button', { name: 'Default for new ones' })).toBeVisible();
  // The chart is on 1D: it is seen while it is selected.
  await page.keyboard.press('Escape');
  await expect(form(page)).toHaveCount(0);
  await page.getByRole('button', { name: 'List of drawings' }).click();
  await expect(page.locator('[data-part=drawing-list]')).toContainText('Only from 1h to 1h');
  await page.keyboard.press('Escape');
  await pick(page, 'Horizontal line');
  await click(page, 300, 300);
  // On 1D a limit of 1h would hide the new one at once.
  const newest = await page.evaluate(
    () => (window.chart.chart.modules as unknown as { drawings: DrawingsApi }).drawings.now.drawings[0]!.drawing,
  );
  expect(newest).toMatchObject({ inputs: { width: 4 } });
  expect(newest).not.toHaveProperty('upTo');
  expect(await errors(page)).toEqual([]);
});

test('stored drawings with a time or a limit that nobody can read: the list and the settings open, and both stay stored', async ({
  page,
}) => {
  await mountDrawings(page);
  await button(page).click();
  await drag(page, [300, 300], [500, 200]);
  const all = () => page.evaluate(() => (window.chart.chart.saved as any).person.drawings.all as object[]);
  await page.evaluate(() => {
    const { chart } = window.chart;
    const { person, ...saved } = structuredClone(chart.saved) as any;
    const [line] = person.drawings.all;
    const [first, last] = line.points;
    const lost = { ...line, key: 'lost', points: [first, { ...last, time: 1.7e18 }] };
    chart.open({ ...saved, person: { ...person, drawings: { all: [{ ...line, key: 'a', upTo: 'soon' }, lost] } } });
  });
  await page.getByRole('button', { name: 'List of drawings' }).click();
  const list = page.locator('[data-part=drawing-list]');
  await expect(list.getByRole('listitem')).toHaveCount(1);
  await expect(list).not.toContainText('soon');
  await list.getByRole('button', { name: /^Lock: / }).click();
  expect(await all()).toMatchObject([{ key: 'a', upTo: 'soon', locked: true }, { key: 'lost' }]);
  await list.getByRole('button', { name: /^Trend line/ }).click();
  await fromMenu(page, 'Settings');
  await expect(choiceIn(form(page), 'Show up to')).toContainText('No limit');
  await form(page).getByRole('button', { name: 'Close' }).click();
  await expect(form(page)).toHaveCount(0);
  expect(await errors(page)).toEqual([]);
});

test('a vertical line has a time and no price, in its settings and in the list', async ({ page }) => {
  await mountDrawings(page, {}, true);
  await page.locator('[aria-roledescription=chart]').focus();
  await page.keyboard.press('Alt+KeyV');
  await click(page, 300, 200);
  await page.evaluate(() => {
    const { drawings } = window.chart.chart.modules as unknown as { drawings: DrawingsApi };
    drawings.edit(drawings.now.selected);
  });
  await expect(form(page)).toBeVisible();
  await expect(form(page).getByText('Price')).toHaveCount(0);
  await expect(form(page).getByText('Date')).toHaveCount(1);
  expect(await errors(page)).toEqual([]);
});
