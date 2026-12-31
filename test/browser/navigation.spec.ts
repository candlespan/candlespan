// The button that goes to a date, and the one back to the latest bar. When `show` answers what is in test/unit/chart/show-place.test.ts.
import { expect, test, type Page } from '@playwright/test';
import type { Drawn } from '../../src/chart/pane-frame.ts';
import type { AnyModule } from '../../src/module-types.ts';
import type { NavigationApi } from '../../src/navigation.ts';
import { generateBars } from '../helpers/bars.ts';
import { nextFrame, open, recordTexts } from './chart-setup.ts';
import { drag } from './input-setup.ts';
import { errors } from './modules-setup.ts';

const DAY = 86_400_000;
/** 1,000 days from 2024-01-01 to 2026-09-26, the newest 100 first. */
const days = generateBars(1000, { start: Date.UTC(2024, 0, 1), step: DAY });
const pagesOf = (count: number) =>
  Array.from({ length: count }, (_, i) => days.slice(1000 - (i + 1) * 100, 1000 - i * 100));

async function mountNavigation(page: Page, count = 10, width = 800, timezone = 'Etc/UTC'): Promise<void> {
  await open(page);
  await page.evaluate(
    ({ pages, width, timezone }) => {
      const { harness } = window;
      window.chart = harness.mount({
        width,
        pages,
        info: { timezone },
        chart: { modules: [harness.navigation() as AnyModule] },
      });
    },
    { pages: pagesOf(count), width, timezone },
  );
  await expect(page.locator('[data-part=legend]')).toContainText(/Close\s\d/);
}

/** The days at the ends of the plot, and how many pages were asked for. */
async function seen(page: Page) {
  await nextFrame(page);
  return page.evaluate(() => {
    const { chart, feed } = window.chart;
    const { bars, from, to } = (chart as unknown as { picture: { drawn: Drawn } }).picture.drawn.frames[0]!;
    const day = (index: number) => new Date(bars[index]!.time).toISOString().slice(0, 10);
    return { from: day(from), to: day(to), requests: feed.calls.filter((call) => call.startsWith('bars')).length };
  });
}
const goTo = (page: Page, day: string | number) =>
  page.evaluate(
    (day) => (window.chart.chart.modules as unknown as { navigation: NavigationApi }).navigation.goTo(day),
    day,
  );
const opener = (page: Page) => page.getByRole('button', { name: 'Go to a date' });
const back = (page: Page) => page.getByRole('button', { name: 'Back to the latest bar' });
const legend = (page: Page) => page.locator('[data-part=legend]').locator('..');

test('a day from the calendar: older bars load, it stands in the plot, and one press leads back', async ({ page }) => {
  await mountNavigation(page);
  test.skip(!(await page.evaluate(() => typeof Temporal === 'object')), 'without Temporal there is a date field');
  await expect(back(page)).toHaveCount(0);
  await opener(page).click();
  // It opens where the chart is.
  await expect(page.getByRole('grid', { name: 'September 2026' })).toBeVisible();
  await expect(page.getByRole('gridcell', { selected: true })).toHaveText('26');
  // Until then a press counts as the second one of a double click on the opener.
  await page.waitForTimeout(600);
  await page.getByRole('button', { name: 'September 2026' }).click();
  await page.getByRole('gridcell', { name: 'March 2026' }).click();
  await page.getByRole('gridcell', { name: /March 12, 2026/ }).click();
  await expect(page.getByRole('grid')).toHaveCount(0);
  await expect(opener(page)).toBeFocused();
  await expect(back(page)).toBeVisible();
  const { from, to } = await seen(page);
  expect([from < '2026-03-12', to > '2026-03-12', to < '2026-05-30']).toEqual([true, true, true]);

  await back(page).click();
  await expect(back(page)).toHaveCount(0);
  expect((await seen(page)).to).toBe('2026-09-26');
  // The button is gone, and the focus with it.
  await expect(page.locator('[aria-roledescription=chart]')).toBeFocused();
  expect(await errors(page)).toEqual([]);
});

test('a browser without Temporal has a date field', async ({ page }) => {
  await page.addInitScript(() => Reflect.deleteProperty(window, 'Temporal'));
  await mountNavigation(page);
  await opener(page).click();
  await page.getByRole('dialog', { name: 'Go to a date' }).locator('input').fill('2025-01-15');
  await page.keyboard.press('Enter');
  await expect(page.getByRole('dialog')).toHaveCount(0);
  await expect.poll(async () => (await seen(page)).to).toMatch(/^2025-0[123]/);
});

test('a chart without bars yet goes there with the first ones, and one that has them loads no more than it needs', async ({
  page,
}) => {
  await open(page);
  const isShown = await page.evaluate((pages) => {
    const { harness } = window;
    window.chart = harness.mount({ pages, chart: { modules: [harness.navigation() as AnyModule] } });
    return (window.chart.chart.modules as unknown as { navigation: NavigationApi }).navigation.goTo('2026-02-01');
  }, pagesOf(10));
  expect(isShown).toBe(true);
  const { from, to, requests } = await seen(page);
  expect([from < '2026-02-01', to > '2026-02-01']).toEqual([true, true]);
  expect(requests).toBeLessThanOrEqual(5);
});

test('before the first price: false, the first bar is shown, and the chart says why', async ({ page }) => {
  await mountNavigation(page, 3);
  expect(await goTo(page, '2020-05-05')).toBe(false);
  await expect(legend(page)).toContainText('No prices before Dec 1, 2025');
  expect((await seen(page)).from).toBe('2025-12-01');
  // The next one takes the text away.
  expect(await goTo(page, '2026-03-12')).toBe(true);
  await expect(legend(page)).not.toContainText('No prices');
});

test('a trader who moves the chart while it loads keeps the place', async ({ page }) => {
  await open(page);
  await page.evaluate((pages) => {
    const { harness } = window;
    window.chart = harness.mount({
      pages: [...pages, 'pending'],
      chart: { modules: [harness.navigation() as AnyModule] },
    });
  }, pagesOf(2));
  await nextFrame(page);
  await page.evaluate(() => {
    const { navigation } = window.chart.chart.modules as unknown as { navigation: NavigationApi };
    void navigation.goTo('2024-02-01').then((isShown) => Object.assign(window, { isShown }));
  });
  await expect(legend(page)).toContainText('Loading back to Feb 1, 2024');
  await drag(page, [300, 200], [360, 200]);
  await expect.poll(() => page.evaluate(() => (window as unknown as { isShown?: boolean }).isShown)).toBe(false);
  await expect(legend(page)).not.toContainText('Loading back');
  expect((await seen(page)).to > '2026-09-01').toBe(true);
});

test('the day of the exchange, also in a daily bar and west of UTC, and a wrong one throws', async ({ page }) => {
  await mountNavigation(page, 10, 800, 'America/New_York');
  // 03:00 in UTC is still the day before there.
  expect(await goTo(page, Date.UTC(2025, 5, 11, 3))).toBe(true);
  await expect.poll(() => goTo(page, '2025-06-10')).toBe(true);
  await expect(goTo(page, '2025-02-30')).rejects.toThrow('goTo needs a day like "2026-03-12"');
});

test.describe('on a phone', () => {
  test.use({ viewport: { width: 390, height: 700 }, hasTouch: true });

  test('the calendar opens from the dock and fits, and the way back is large enough for a finger', async ({ page }) => {
    await mountNavigation(page, 10, 374);
    await opener(page).tap();
    const dialog = (await page.getByRole('dialog', { name: 'Go to a date' }).boundingBox())!;
    expect([dialog.x >= 0, dialog.x + dialog.width <= 390, dialog.y >= 0]).toEqual([true, true, true]);
    await page.keyboard.press('Escape');
    expect(await goTo(page, '2025-12-24')).toBe(true);
    const { width, height } = (await back(page).boundingBox())!;
    expect([width, height]).toEqual([44, 44]);
    await back(page).tap();
    await expect(back(page)).toHaveCount(0);
  });
});

test('weeks that begin on Sunday: a Sunday is marked at its own week, and percent since it counts from the one before', async ({
  page,
}) => {
  await recordTexts(page);
  await open(page);
  const SUNDAY = Date.UTC(2026, 2, 8);
  await page.evaluate(
    (bars) => {
      const { harness } = window;
      const day = ['10:00-15:00'];
      window.chart = harness.mount({
        pages: [bars],
        info: { intervals: ['1W'], hours: { week: { sun: day, mon: day, tue: day, wed: day, thu: day } } },
        chart: {
          interval: '1W',
          modules: [
            harness.navigation() as AnyModule,
            harness.scales.priceScale({ initial: { labels: 'percent', since: '2026-03-08' } }) as AnyModule,
          ],
        },
      });
    },
    generateBars(100, { start: SUNDAY - 80 * 7 * DAY, step: 7 * DAY }),
  );
  await expect(legend(page)).toContainText('% since the close of the week of Mar 1, 2026');
  expect(await goTo(page, '2026-03-08')).toBe(true);
  await nextFrame(page);
  const { mark, bar } = await page.evaluate((time) => {
    const { drawn } = (window.chart.chart as unknown as { picture: { drawn: Drawn } }).picture;
    const { bars, x } = drawn.frames[0]!;
    const { texts } = window as unknown as { texts: { text: string; x: number }[] };
    const mark = texts.filter(({ text }) => text === 'Mar 8, 2026').at(-1)!.x;
    return { mark, bar: x(bars.findIndex((each) => each.time === time)) };
  }, SUNDAY);
  // The text begins 6 px beside the line.
  expect(Math.abs(mark - 6 - bar)).toBeLessThan(2);
});
