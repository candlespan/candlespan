// What lies over the plot while a module has the input: every press goes through it.
import { expect, test, type Locator, type Page } from '@playwright/test';
import { more, nextFrame, overRow } from './chart-setup.ts';
import { giveFinger } from './finger-setup.ts';
import { heightOf, watchMenus } from './hits-setup.ts';
import { at, move } from './input-setup.ts';
import { click, heard, under } from './point-input-setup.ts';
import { chartHasFocus } from './hit-list-setup.ts';
import { mountPinned } from './pinned-setup.ts';
import { toucher } from './touch.ts';

declare global {
  interface Window {
    overPressed: string[]; // the buttons in the legend
  }
}

/** A chart with an element at 103, rows with a button, a line at 105 and a module that can take the input. */
async function mountOver(page: Page, { rows = 1, width = 800, points = Infinity } = {}): Promise<void> {
  await mountPinned(page, [{ value: 103, controls: true }], { width });
  await page.evaluate(
    ({ rows, points }) => {
      const { inputTaker, pickable, study } = window.harness;
      window.overPressed = [];
      const actions = (label: string) => [
        { icon: 'remove' as const, label: `Remove ${label}`, run: () => void window.overPressed.push(label) },
      ];
      const studies = Array.from({ length: rows }, (_, i) =>
        study(`Average ${i + 1}`, { actions: actions(`Average ${i + 1}`) }),
      );
      window.taker = inputTaker({ points });
      window.under = pickable([{ name: 'line', value: 105, title: 'Line', menu: true }]);
      const own = study('Own', { own: true, actions: actions('Own') });
      window.chart.chart.update({ modules: [...window.pins, ...studies, own, window.under, window.taker] });
    },
    { rows, points },
  );
  await nextFrame(page);
}

const start = async (page: Page) => (await page.evaluate(() => window.taker.start()), nextFrame(page));
const end = (page: Page) => page.evaluate(() => window.taker.end());
const go = (page: Page) => page.locator('[data-part=elements] button');
const remove = (page: Page, label: string) => page.locator(`button[aria-label="Remove ${label}"]`);
const inert = (page: Page) => page.evaluate(() => document.querySelectorAll('[inert]').length);

/** The middle of an element, in the chart. */
async function middle(page: Page, element: Locator): Promise<[number, number]> {
  const [left, top] = await at(page, 0, 0);
  const box = (await element.boundingBox())!;
  return [Math.round(box.x + box.width / 2 - left), Math.round(box.y + box.height / 2 - top)];
}

/** What a pointer hits there. */
const hitBy = async (page: Page, x: number, y: number) =>
  page.evaluate(([x, y]) => document.elementFromPoint(x, y)?.tagName, await at(page, x, y));

test('what is over the plot lets the pointer through', async ({ page }) => {
  await mountOver(page);
  const [x, y] = await middle(page, go(page));
  expect(await hitBy(page, x, y)).toBe('BUTTON');
  await start(page);
  expect(await hitBy(page, x, y)).toBe('CANVAS');
  await click(page, x, y);
  expect(await heard(page)).toEqual([`press ${x} ${y}`]);
  await end(page);
  expect(await hitBy(page, x, y)).toBe('BUTTON');
  await click(page, x, y);
  expect([await page.evaluate(() => window.pins[0]!.seen.pressed), await heard(page)]).toEqual([1, []]);
});

test('the buttons of the legend and the one that folds it neither, those of the second pane still work', async ({
  page,
}) => {
  await mountOver(page, { rows: 8, width: 500 });
  await overRow(page, 'Average 1');
  const button = await middle(page, remove(page, 'Average 1').first());
  const fold = await middle(page, more(page));
  await start(page);
  for (const [x, y] of [button, fold]) {
    await click(page, x, y);
    expect(await heard(page)).toEqual([`press ${x} ${y}`]);
  }
  await expect(page.locator('[data-part=legend-list]')).toHaveCount(0);
  expect(await page.evaluate(() => window.overPressed)).toEqual([]);
  await overRow(page, 'Own');
  await remove(page, 'Own').click();
  expect([await page.evaluate(() => window.overPressed), await heard(page)]).toEqual([['Own'], []]);
});

test('an element and a row that come while it is on are inert, and all of them are back after end()', async ({
  page,
}) => {
  await mountOver(page);
  await start(page);
  await page.evaluate(() => {
    const { harness, pins, taker, under } = window;
    window.pins = [harness.pinned(107, { controls: true })];
    const actions = [
      { icon: 'remove' as const, label: 'Remove Late', run: () => void window.overPressed.push('Late') },
    ];
    window.chart.chart.update({ modules: [taker, under, ...pins, ...window.pins, harness.study('Late', { actions })] });
  });
  await nextFrame(page);
  const element = await middle(page, go(page).last());
  await overRow(page, 'Late');
  const row = await middle(page, remove(page, 'Late'));
  for (const [x, y] of [element, row]) {
    expect(await hitBy(page, x, y)).toBe('CANVAS');
    await click(page, x, y);
  }
  expect(await heard(page)).toHaveLength(2);
  await end(page);
  expect(await inert(page)).toBe(0);
  await click(page, ...element);
  await overRow(page, 'Late');
  await click(page, ...row);
  expect(await page.evaluate(() => [window.pins[0]!.seen.pressed, window.overPressed])).toEqual([1, ['Late']]);
});

test('a row under a still mouse shows no hover', async ({ page }) => {
  await mountOver(page);
  const opacity = () => remove(page, 'Average 1').evaluate((button) => getComputedStyle(button.parentElement!).opacity);
  await overRow(page, 'Average 1');
  expect(await opacity()).toBe('1');
  await start(page);
  expect(await opacity()).toBe('0');
  await overRow(page, 'Average 1');
  expect(await opacity()).toBe('0');
  await end(page);
  await move(page, 300, 200);
  await overRow(page, 'Average 1');
  expect(await opacity()).toBe('1');
});

test('the focus was in a field over the plot: the chart has it', async ({ page }) => {
  await mountOver(page);
  await page.locator('[data-part=elements] input').focus();
  await start(page);
  expect(await chartHasFocus(page)).toBe(true);
});

test('"Not live", the prices and what a screen reader is told are not inert', async ({ page }) => {
  await mountOver(page);
  await start(page);
  await page.evaluate(() => window.chart.feed.disconnect());
  await expect(page.getByText('Not live')).toBeVisible();
  const inert = await page.evaluate(() => {
    const parts = document.querySelectorAll('[data-part=legend], [data-part=stale], [aria-live], [role=status]');
    return [...parts].map((each) => each.closest('[inert]') !== null);
  });
  expect(inert.length).toBeGreaterThan(2);
  expect(inert).not.toContain(true);
});

test('no menu: the right button on something, the menu key', async ({ page, browserName }) => {
  await mountOver(page);
  await start(page);
  const y = Math.round(await heightOf(page, 105));
  const menus = await watchMenus(page);
  await click(page, 300, y, { button: 'right' });
  expect(await menus()).toEqual([true]);
  await click(page, ...(await middle(page, go(page))), { button: 'right' });
  expect(await menus()).toEqual([true]);
  // Only there a test gets the event of that key.
  if (browserName === 'chromium') {
    await page.keyboard.press('ContextMenu');
    expect(await menus()).toEqual([true]);
  }
  expect([await heard(page), (await under(page)).filter((each) => !each.startsWith('key'))]).toEqual([[], []]);
});

test.describe('with a finger', () => {
  test.use({ hasTouch: true });

  test('a press goes through an element, and a tap of 0.6 s on something with a menu is a press', async ({
    page,
    browserName,
  }) => {
    await giveFinger(page, browserName);
    await mountOver(page);
    await start(page);
    const menus = await watchMenus(page);
    const touch = await toucher(page, browserName);
    const y = Math.round(await heightOf(page, 105));
    const button = await middle(page, go(page));
    for (const [x, at] of [button, [300, y]] as const) {
      await touch('start', [0, x, at]);
      await page.waitForTimeout(600);
      await touch('end', [0, x, at]);
      expect(await heard(page)).toEqual([`press ${x} ${at}`]);
    }
    expect(await menus()).not.toContain(false);
    expect([await under(page), await page.evaluate(() => window.pins[0]!.seen.pressed)]).toEqual([[], 0]);
  });
});

test('a double click for the last point: the button under it is not pressed, 600 ms later it is', async ({ page }) => {
  await mountOver(page, { points: 1 });
  const [x, y] = await middle(page, go(page));
  await start(page);
  await click(page, x, y, { clickCount: 2 });
  const pressed = () => page.evaluate(() => window.pins[0]!.seen.pressed);
  expect([await heard(page), await pressed()]).toEqual([[`press ${x} ${y}`], 0]);
  await page.waitForTimeout(600);
  expect(await inert(page)).toBe(0);
  await click(page, x, y);
  expect(await pressed()).toBe(1);
});

test('a click 40 px beside the last point 100 ms later selects a line there', async ({ page }) => {
  await mountOver(page, { points: 1 });
  await start(page);
  const y = Math.round(await heightOf(page, 105));
  // Both in one call: on a busy computer two calls can be too far apart for a double click.
  await click(page, 300, y, { clickCount: 2 });
  await click(page, 340, y);
  expect([await heard(page), await under(page)]).toEqual([[`press 300 ${y}`], ['press line']]);
});
