// The form with exact prices and times, and the list. What lock, hide and copy mean is in test/unit/drawings/manage.test.ts.
import { expect, test, type Page } from '@playwright/test';
import type { Drawn } from '../../src/chart/pane-frame.ts';
import type { DrawingsApi } from '../../src/drawings.ts';
import { nextFrame } from './chart-setup.ts';
import { bar, button, fromMenu, inputs, lines, mountDrawings } from './drawings-setup.ts';
import { at, drag } from './input-setup.ts';
import { errors } from './modules-setup.ts';
import type { MountOptions } from './page.ts';

const form = (page: Page) => page.locator('[data-part=drawing-form]').getByRole('dialog').first();
const list = (page: Page) => page.getByRole('dialog', { name: /^Drawings of / });
const inBar = (page: Page, name: string) => bar(page).getByRole('button', { name, exact: true });
const field = (page: Page, point: number, name: string) =>
  form(page)
    .getByRole('group', { name: `Point ${point}` })
    .getByLabel(name);
const points = (page: Page) =>
  page.evaluate(() => {
    const { drawings } = window.chart.chart.modules as unknown as { drawings: DrawingsApi };
    return drawings.now.drawings[0]!.drawing.points.map(({ time, price }) => [
      new Date(time).toISOString().slice(0, 16),
      price,
    ]);
  });
/** For 300 ms after a press none on another button near it counts. */
const wait = (page: Page) => page.waitForTimeout(350);

const MINUTES = { step: 60_000, chart: { interval: '1m' } } as const;

async function drawLine(page: Page, options: MountOptions = {}): Promise<void> {
  await mountDrawings(page, options);
  await button(page).click();
  await drag(page, [300, 300], [500, 200]);
  await expect(bar(page)).toBeVisible();
}

test('the exact price, date and time of a point, and a text at the line', async ({ page }) => {
  await drawLine(page, MINUTES);
  await fromMenu(page, 'Settings');
  await expect(form(page)).toHaveAccessibleName('Trend line');
  await expect(form(page).getByLabel('Text')).toBeFocused();
  await page.keyboard.type('Support');
  const [before] = (await points(page)) as [[string, number]];
  await field(page, 1, 'Price').fill('99,5');
  await field(page, 1, 'Price').press('Enter');
  expect(await points(page)).toMatchObject([[before[0], 99.5], {}]);
  await expect(field(page, 1, 'Price')).toHaveValue('99.50');

  await field(page, 1, 'Price').fill('much');
  await field(page, 2, 'Price').focus();
  await expect(field(page, 1, 'Price')).toHaveAttribute('aria-invalid', 'true');
  await expect(form(page)).toContainText('Not a number');
  expect(await points(page)).toMatchObject([[before[0], 99.5], {}]);

  // One bar earlier, on the clock of the axis.
  const typed = await field(page, 2, 'Time').inputValue();
  const time = new Date(Date.parse(`2026-01-01T${typed}Z`) - 60_000).toISOString().slice(11, 16);
  const [, last] = (await points(page)) as [unknown, [string, number]];
  await field(page, 2, 'Time').fill(time);
  await field(page, 2, 'Time').press('Enter');
  const [, moved] = (await points(page)) as [unknown, [string, number]];
  expect(Date.parse(`${last[0]}Z`) - Date.parse(`${moved[0]}Z`)).toBe(60_000);

  // The undo of the chart, from a button of the form.
  await form(page).getByRole('button', { name: 'Close' }).focus();
  await page.keyboard.press('Control+z');
  expect((await points(page))[1]).toEqual(last);
  await page.keyboard.press('Escape');
  await expect(form(page)).toHaveCount(0);
  await expect(page.locator('[aria-roledescription=chart]')).toBeFocused();
  expect(await errors(page)).toEqual([]);
});

test('a day out of the calendar, over the form', async ({ page }) => {
  await drawLine(page, MINUTES);
  test.skip(!(await page.evaluate(() => typeof Temporal === 'object')), 'without Temporal the form has a date field');
  await fromMenu(page, 'Settings');
  const [[before]] = (await points(page)) as [[string]];
  const day = new Date(`${before}Z`);
  await field(page, 1, 'Date').click();
  await page.waitForTimeout(550);
  const next = new Date(day.getTime() + 86_400_000);
  const name = new Intl.DateTimeFormat('en', { dateStyle: 'full', timeZone: 'UTC' }).format(next);
  const cell = page.getByRole('gridcell', { name, exact: true });
  await expect(page.getByRole('grid')).toBeVisible();
  await cell.click();
  await expect(page.getByRole('grid')).toHaveCount(0);
  await expect(field(page, 1, 'Date')).toBeFocused();
  expect((await points(page))[0]![0]).toBe(next.toISOString().slice(0, 16));
  await expect(form(page)).toContainText('Approximate: worked out from the bars, without holidays');
  expect(await errors(page)).toEqual([]);
});

test('each button of the list says which drawing it is about, also among several of one tool', async ({ page }) => {
  await mountDrawings(page, {}, true);
  await page.evaluate(() => {
    const { drawings } = window.chart.chart.modules as unknown as { drawings: DrawingsApi };
    const [from, to] = [Date.UTC(2026, 1, 2), Date.UTC(2026, 1, 20)];
    const line = (price: number, text?: string) => ({
      tool: 'trend-line',
      points: [
        { time: from, price },
        { time: to, price: price + 1 },
      ],
      ...(text && { inputs: { text } }),
    });
    for (const each of [line(100), line(102, 'Support')]) {
      drawings.add(each);
    }
    drawings.add({ tool: 'vertical-line', points: [{ time: from, price: 100 }] });
    drawings.list.open();
  });
  const names = await list(page)
    .getByRole('listitem')
    .evaluateAll((rows) =>
      rows.map((row) => [...row.querySelectorAll('button[aria-label]')].map((each) => each.getAttribute('aria-label'))),
    );
  const of = (which: string) => ['Hide', 'Lock', 'Delete'].map((what) => `${what}: ${which}`);
  expect(names).toEqual([
    of('Vertical line Feb 2'),
    of('Trend line: Support 102.00 – 103.00'),
    of('Trend line 100.00 – 101.00'),
  ]);
});

test('the list: pick, hide, lock, copy, and delete all but the locked one', async ({ page }) => {
  await drawLine(page);
  await inBar(page, 'Lock').click();
  await expect(inBar(page, 'Lock')).toHaveAttribute('aria-pressed', 'true');
  const before = await lines(page);
  await drag(page, [400, 250], [400, 300]);
  expect((await lines(page))[0]!.ends.map(([, y]) => y)).toEqual(before[0]!.ends.map(([, y]) => y));
  await inBar(page, 'Copy').click();
  await expect(inBar(page, 'Lock')).toHaveAttribute('aria-pressed', 'false');
  await wait(page);
  await fromMenu(page, 'Hide');
  await expect(bar(page)).toHaveCount(0);

  await page.getByRole('button', { name: 'List of drawings' }).click();
  const rows = list(page).getByRole('listitem');
  await expect(rows).toHaveCount(2);
  await expect(rows.first().getByRole('button', { name: /^Hide: / })).toHaveAttribute('aria-pressed', 'true');
  await rows
    .first()
    .getByRole('button', { name: /^Trend line/ })
    .click();
  await expect(bar(page)).toBeVisible();
  await wait(page);
  await rows
    .first()
    .getByRole('button', { name: /^Hide: / })
    .click();
  await expect(rows.first().getByRole('button', { name: /^Hide: / })).toHaveAttribute('aria-pressed', 'false');
  await wait(page);
  await list(page).getByRole('button', { name: 'Delete all' }).click();
  await expect(list(page).getByRole('alert')).toContainText('Locked ones stay');
  await expect(list(page).getByRole('button', { name: 'Cancel' })).toBeFocused();
  await wait(page);
  await list(page).getByRole('button', { name: 'Delete all' }).click();
  await expect(rows).toHaveCount(1);
  await expect(list(page)).toBeFocused();
  await expect(rows.getByRole('button', { name: /^Lock: / })).toHaveAttribute('aria-pressed', 'true');
  await wait(page);
  await rows.getByRole('button', { name: /^Delete: / }).click();
  await expect(list(page)).toContainText('No drawings');
  // The focus is still in the list.
  await expect(list(page)).toBeFocused();
  await page.keyboard.press('Escape');
  await expect(list(page)).toHaveCount(0);
  expect(await errors(page)).toEqual([]);
});

test('"Lock all" of the list locks and unlocks, and a line that is drawn after "Hide all" stays', async ({ page }) => {
  await drawLine(page);
  await page.getByRole('button', { name: 'List of drawings' }).click();
  const [lockAll, hideAll] = ['Lock all', 'Hide all'].map((name) => list(page).getByRole('button', { name }));
  await lockAll!.click();
  await expect(lockAll!).toHaveAttribute('aria-pressed', 'true');
  const lock = list(page).getByRole('button', { name: /^Lock: / });
  await expect(lock).toHaveAttribute('aria-pressed', 'true');
  await wait(page);
  // One that is not locked, and it is not all any more.
  await lock.click();
  await expect(lockAll!).toHaveAttribute('aria-pressed', 'false');
  await wait(page);
  await hideAll!.click();
  await expect(hideAll!).toHaveAttribute('aria-pressed', 'true');
  await page.keyboard.press('Escape');
  await button(page).click();
  await drag(page, [300, 350], [500, 250]);
  await expect(bar(page)).toBeVisible();
  await page.getByRole('button', { name: 'List of drawings' }).click();
  await expect(list(page).getByRole('listitem')).toHaveCount(2);
  await expect(hideAll!).toHaveAttribute('aria-pressed', 'true');
  // It is seen without being selected: a press on it selects it.
  await page.keyboard.press('Escape');
  await page.evaluate(() => (window.chart.chart.modules as unknown as { drawings: DrawingsApi }).drawings.select(null));
  await expect(bar(page)).toHaveCount(0);
  await page.mouse.click(...(await at(page, 400, 300)));
  await expect(bar(page)).toBeVisible();
  expect(await errors(page)).toEqual([]);
});

test('an undo that takes the last line away leaves the focus in the list', async ({ page }) => {
  await drawLine(page);
  await page.getByRole('button', { name: 'List of drawings' }).click();
  await list(page).getByRole('button', { name: 'Lock all' }).focus();
  await page.keyboard.press('ControlOrMeta+z');
  await expect(list(page)).toContainText('No drawings');
  await expect(list(page)).toBeFocused();
  await page.keyboard.press('Escape');
  await expect(list(page)).toHaveCount(0);
  expect(await errors(page)).toEqual([]);
});

test('a press in the list brings a line that is out of the picture back, with its prices', async ({ page }) => {
  await drawLine(page);
  const [before] = await lines(page);
  await drag(page, [200, 400], [700, 400]);
  await drag(page, [200, 400], [700, 400]);
  const away = (await lines(page))[0]!.ends.map(([x]) => x!);
  expect(Math.min(...away)).toBeGreaterThan(744);
  await page.getByRole('button', { name: 'List of drawings' }).click();
  await list(page)
    .getByRole('button', { name: /^Trend line/ })
    .click();
  const inPlot = async () => (await lines(page))[0]!.ends.every(([x, y]) => x! > 0 && x! < 744 && y! > 0 && y! < 440);
  await expect.poll(inPlot).toBe(true);
  const [after] = await lines(page);
  expect(after!.ends[1]![0]! - after!.ends[0]![0]!).toBe(before!.ends[1]![0]! - before!.ends[0]![0]!);
  await expect(bar(page)).toBeVisible();
  expect(await errors(page)).toEqual([]);
});

test('"Delete all" with only locked drawings: the question goes, and they stay', async ({ page }) => {
  await drawLine(page);
  await page.getByRole('button', { name: 'List of drawings' }).click();
  for (const name of ['Lock all', 'Delete all', 'Delete all']) {
    await wait(page);
    await list(page).getByRole('button', { name }).click();
  }
  await expect(list(page).getByRole('alert')).toBeHidden();
  await expect(list(page).getByRole('button', { name: 'Hide all' })).toBeVisible();
  await expect(list(page).getByRole('listitem')).toHaveCount(1);
  await expect(list(page)).toBeFocused();
});

test('"Delete all" was asked about one symbol, and another one comes: the question is gone, and so is nothing else', async ({
  page,
}) => {
  await drawLine(page);
  const show = (symbol: string) =>
    page.evaluate(async (symbol) => {
      const { chart, feed } = window.chart;
      feed.pages = [await feed.getBars({}, new AbortController().signal)];
      feed.info = { ...feed.info, id: symbol, name: symbol };
      chart.update({ symbol });
    }, symbol);
  await show('OTHER');
  await expect(bar(page)).toHaveCount(0);
  await button(page).click();
  await drag(page, [300, 300], [500, 200]);
  await page.getByRole('button', { name: 'List of drawings' }).click();
  await list(page).getByRole('button', { name: 'Delete all' }).click();
  await expect(list(page).getByRole('button', { name: 'Cancel' })).toBeFocused();
  await show('AAPL');
  await expect(list(page).getByRole('listitem')).toHaveCount(1);
  await expect(list(page).getByRole('alert')).toBeHidden();
  // While the bars load the list has no place, and gives the focus to the chart.
  await expect(page.locator('[aria-roledescription=chart]')).toBeFocused();
  await wait(page);
  await list(page).getByRole('button', { name: 'Delete all' }).click();
  await expect(list(page).getByRole('alert')).toBeVisible();
  await expect(list(page).getByRole('listitem')).toHaveCount(1);
});

test('how the list and the form look', async ({ page }) => {
  await drawLine(page);
  await page.evaluate(() => {
    window.chart.setLook({ theme: 'light' });
    const { drawings } = window.chart.chart.modules as unknown as { drawings: DrawingsApi };
    const { key } = drawings.now.drawings[0]!.drawing;
    drawings.change(key, { inputs: { text: 'Support' }, locked: true });
    drawings.copy(key);
  });
  await page.getByRole('button', { name: 'List of drawings' }).click();
  await nextFrame(page);
  await page.mouse.move(700, 480);
  await expect(page.locator('[aria-roledescription=chart]')).toHaveScreenshot('drawing-list.png');
  await fromMenu(page, 'Settings');
  await form(page).focus();
  await nextFrame(page);
  await page.mouse.move(700, 480);
  await expect(page.locator('[aria-roledescription=chart]')).toHaveScreenshot('drawing-form.png');
});

test('the menu of a drawing brings it to the front, and behind the others', async ({ page }) => {
  await drawLine(page);
  await inBar(page, 'Copy').click();
  const order = () =>
    page.evaluate(() => {
      const { now: state } = (window.chart.chart.modules as unknown as { drawings: DrawingsApi }).drawings;
      return state.drawings.map(({ drawing }) => drawing.key === state.selected);
    });
  expect(await order()).toEqual([true, false]);
  await wait(page);
  await fromMenu(page, 'Send to back');
  expect(await order()).toEqual([false, true]);
  await fromMenu(page, 'Bring to front');
  expect(await order()).toEqual([true, false]);
  expect(await errors(page)).toEqual([]);
});

test('after a split the line stays and says that prices have changed, until "Keep it as it is"', async ({ page }) => {
  await drawLine(page);
  const prices = () =>
    page.evaluate(() =>
      (window.chart.chart.modules as unknown as { drawings: DrawingsApi }).drawings.now.drawings[0]!.drawing.points.map(
        ({ price }) => price,
      ),
    );
  const before = await prices();
  await expect(bar(page).getByRole('status')).toBeHidden();
  await page.evaluate(() => {
    const { chart, feed } = window.chart;
    const { bars } = (chart as unknown as { picture: { drawn: Drawn } }).picture.drawn.frames[0]!;
    const after = (price: number) => price / 1.1;
    feed.pages = [
      bars.map(({ open, high, low, close, ...rest }) => ({
        ...rest,
        open: after(open),
        high: after(high),
        low: after(low),
        close: after(close),
      })),
    ];
    chart.reload();
  });
  await expect(bar(page).getByRole('status')).toHaveText('Prices have changed');
  expect(await prices()).toEqual(before);
  // The line is above the picture now.
  await drag(page, [770, 100], [770, 300]);
  await drag(page, [600, 250], [600, 400]);
  await expect(page.locator('[aria-roledescription=chart]')).toHaveScreenshot('drawing-split.png');
  await page.getByRole('button', { name: 'List of drawings' }).click();
  const listed = list(page).getByRole('button', { name: /^Trend line/ });
  await expect(listed).toContainText('Prices have changed');
  await wait(page);
  await bar(page).getByRole('button', { name: 'Keep it as it is' }).click();
  await expect(bar(page).getByRole('status')).toBeHidden();
  await expect(bar(page).getByRole('button', { name: 'More' })).toBeFocused();
  await expect(listed).not.toContainText('Prices have changed');
  expect(await prices()).toEqual(before);
  expect(await errors(page)).toEqual([]);
});

test('levels stand in the form with the comma of the language, and are stored with a point', async ({ page }) => {
  await mountDrawings(page, {}, true);
  await page.evaluate(() => {
    const { drawings, drawingTools, language, generateBars } = window.harness;
    window.chart.chart.update({ modules: [drawings({ available: drawingTools }), language({ locale: 'de' })] });
    const { drawings: api } = window.chart.chart.modules as unknown as { drawings: DrawingsApi };
    const bars = generateBars(120, { step: 86_400_000 });
    const points = [100, 110].map((i) => ({ time: bars[i]!.time, price: bars[i]!.close, interval: '1D' as const }));
    api.select(api.add({ tool: 'fibonacci', points }).key);
  });
  await fromMenu(page, 'Settings');
  const levels = form(page).getByLabel('Levels');
  await expect(levels).toHaveValue('0 0,236 0,382 0,5 0,618 0,786 1');
  await levels.fill('0 0,5 1.618');
  await levels.press('Enter');
  await expect(levels).toHaveValue('0 0,5 1,618');
  expect(await inputs(page)).toMatchObject({ levels: '0 0.5 1.618' });
  expect(await errors(page)).toEqual([]);
});
