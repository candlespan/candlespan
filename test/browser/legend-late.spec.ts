// A row in the legend that says that a value is late, or why there is none.
import { expect, test, type Page } from '@playwright/test';
import type { LegendRow } from '../../src/module-types.ts';
import { more, mount, nextFrame, openList } from './chart-setup.ts';
import { rows } from './modules-setup.ts';

type Plain = Omit<LegendRow, 'actions'> & { again?: string };

declare global {
  interface Window {
    lateRow: Plain | null; // what the study of the test says
    agains: string[]; // the buttons that were pressed
    heardLate: string[];
  }
}

interface Setup {
  own?: boolean;
  width?: number;
  legend?: false;
  look?: 'dark' | 'light';
  polish?: boolean;
}

const VALUE = { text: '101.24', color: '#3b82f6' };

/** A chart with a study whose row the test sets. Keeps what a screen reader is told in window.heardLate. */
async function mountLate(
  page: Page,
  row: Plain | null,
  { own = false, width = 800, legend, look = 'dark', polish }: Setup = {},
) {
  await mount(page, { pages: ['pending'] });
  await page.evaluate(
    ({ row, own, width, legend, look, polish }) => {
      const { harness, chart } = window;
      chart.chart.destroy();
      chart.box.remove();
      Object.assign(window, { lateRow: row, agains: [], heardLate: [] });
      const layer = {
        range: () => null,
        draw() {},
        legend() {
          if (!window.lateRow) {
            return null;
          }
          const { again, ...rest } = window.lateRow;
          const press = () => void window.agains.push(again!);
          return {
            key: 'flow',
            ...rest,
            ...(again && { actions: [{ icon: 'again' as const, label: again, run: press }] }),
          };
        },
      };
      const language = harness.language(polish ? harness.pl : { locale: 'en-US' });
      const modules = [harness.theme(harness[look]), language, harness.study('flow', { own, layer })];
      window.chart = harness.mount({ width, chart: { modules, ...(legend === false && { legend }) } });
      for (const region of window.chart.box.querySelectorAll('[aria-live]')) {
        // The button of the state is in its region also while it is hidden, which a screen reader passes over.
        const words = () => region.textContent.replace(/Retry$/, '');
        const hear = () => words() && window.heardLate.push(words());
        new MutationObserver(hear).observe(region, { childList: true, characterData: true, subtree: true });
      }
    },
    { row, own, width, legend, look, polish },
  );
  await nextFrame(page);
}

async function say(page: Page, row: Plain | null): Promise<void> {
  await page.evaluate((row) => {
    window.lateRow = row;
    window.chart.feed.emit(window.harness.generateBars(120, { step: 86_400_000 }).at(-1)!);
  }, row);
  await nextFrame(page);
}

const row = (page: Page) => page.locator('[data-part=legend-row]').filter({ hasText: 'Flow' });
const note = (page: Page) => page.locator('[data-part=legend-row] [data-part=legend-note]');
const heard = (page: Page) => page.evaluate(() => window.heardLate);

test('a late value: another color in front of it, a dotted line and ", late" for a screen reader, all gone when it is in time', async ({
  page,
}) => {
  await mountLate(page, { label: 'Flow', values: [{ ...VALUE, late: true }, VALUE] });
  await expect(row(page)).toHaveText('Flow101.24, late101.24');
  const look = () =>
    row(page)
      .getByText('101.24', { exact: true })
      .evaluateAll((values) =>
        values.map((value) => [getComputedStyle(value).backgroundImage, getComputedStyle(value).textDecorationStyle]),
      );
  const [late, own] = await look();
  expect(late![1]).toBe('dotted');
  expect(own).toEqual([expect.stringContaining('rgb(59, 130, 246)'), 'solid']);
  expect(late![0]).not.toBe(own![0]);
  await say(page, { label: 'Flow', values: [VALUE, VALUE] });
  await expect(row(page)).toHaveText('Flow101.24101.24');
  expect(await look()).toEqual([own, own]);
});

test('late in Polish', async ({ page }) => {
  await mountLate(page, { label: 'Flow', values: [{ ...VALUE, late: true }] }, { polish: true });
  await expect(row(page)).toHaveText('Flow101.24, opóźniona');
});

test('a note stands behind the values, and a long one wraps in front of the axis', async ({ page }) => {
  const text = 'the server of the broker has not answered for a while, and the chart asks it again in a minute';
  for (const own of [false, true]) {
    await mountLate(page, { label: 'Flow', values: [VALUE], note: { text, kind: 'error' } }, { own, width: 390 });
    const [value, words] = [await row(page).getByText('101.24').boundingBox(), await note(page).boundingBox()];
    expect(words!.y + words!.height).toBeGreaterThan(value!.y + value!.height);
    expect(words!.height).toBeGreaterThan(30);
    const end = await page.evaluate(() => {
      const { box, chart } = window.chart;
      const { layout } = (chart as unknown as { picture: { layout: { width: number } } }).picture;
      return box.getBoundingClientRect().left + layout.width;
    });
    expect(words!.x + words!.width).toBeLessThanOrEqual(end);
  }
});

test('a quiet note is in the line and in its list, an error has a line of its own', async ({ page }) => {
  const quiet: Plain = { label: 'Flow', values: [], note: { text: 'waits for its list', kind: 'quiet' } };
  await mountLate(page, { ...quiet, always: true });
  await expect(page.locator('[data-part=legend-line]')).toContainText('Flowwaits for its list');
  await expect(more(page)).toBeHidden();
  await page.evaluate(() => (window.chart.box.style.width = '150px'));
  await nextFrame(page);
  await openList(page);
  await expect(page.locator('[data-part=legend-item]')).toHaveText('Flowwaits for its list');
  await page.keyboard.press('Escape');
  await say(page, { label: 'Flow', values: [], note: { text: 'failed', kind: 'error' } });
  await expect(page.locator('[data-part=legend-line]')).toHaveCount(0);
  expect(await rows(page)).toEqual(['Flowfailed']);
});

test('"again": seen without a mouse, reached with Tab, runs once, and keeps the focus while the note changes', async ({
  page,
  browserName,
}) => {
  for (const own of [false, true]) {
    const ask = (text: string) => ({
      label: 'Flow',
      values: [],
      note: { text, kind: 'error' as const },
      again: 'Try Flow again',
    });
    await mountLate(page, ask('no answer'), { own });
    const button = page.getByRole('button', { name: 'Try Flow again' });
    expect(await button.evaluate((each) => getComputedStyle(each.parentElement!).opacity)).toBe('1');
    await page.locator('[role=group]').focus();
    await page.keyboard.press(browserName === 'webkit' ? 'Alt+Tab' : 'Tab');
    await expect(button).toBeFocused();
    await page.keyboard.press('Enter');
    await say(page, ask('no answer for 20 s'));
    await expect(button).toBeFocused();
    expect(await page.evaluate(() => window.agains)).toEqual(['Try Flow again']);
  }
});

test('an error is spoken once with its text, and again only for another text', async ({ page }) => {
  await mountLate(page, null);
  const failed = (label: string, text = 'gave no usable answer') => ({
    label,
    values: [],
    note: { text, kind: 'error' as const },
  });
  for (let i = 0; i < 20; i++) {
    await say(page, failed(`Flow ${i}`));
  }
  expect(await heard(page)).toEqual(['Flow 0: gave no usable answer']);
  await say(page, failed('Flow 14', 'no answer'));
  expect(await heard(page)).toEqual(['Flow 0: gave no usable answer', 'Flow 14: no answer']);
});

test('a quiet note is never spoken, also with always, and shows with legend: false', async ({ page }) => {
  await mountLate(page, null, { legend: false });
  await say(page, { label: 'Flow', values: [], always: true, note: { text: 'not available here', kind: 'quiet' } });
  await expect(note(page)).toHaveText('not available here');
  expect(await heard(page)).toEqual([]);
});

for (const look of ['dark', 'light'] as const) {
  test(`how it looks, ${look}`, async ({ page }) => {
    const error = {
      label: 'Flow 14',
      values: [{ ...VALUE, late: true }],
      note: { text: 'no answer', kind: 'error' as const },
    };
    await mountLate(page, { ...error, again: 'Try Flow 14 again' }, { look });
    await expect(page.locator('body > div')).toHaveScreenshot(`legend-error-${look}.png`, { threshold: 0.05 });
    await say(page, { ...error, note: { text: 'waits for the server', kind: 'quiet' } });
    await expect(page.locator('body > div')).toHaveScreenshot(`legend-quiet-${look}.png`, { threshold: 0.05 });
  });
}
