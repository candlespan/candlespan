import { expect, test, type Page } from '@playwright/test';
import type { EventsApi } from '../../src/events.ts';
import { dividend, news, trade } from '../helpers/some-events.ts';
import { nextFrame } from './chart-setup.ts';
import { api, closeOf, DAY, FIRST, mountEvents, placeOf, settled } from './events-setup.ts';
import { items, list as severalThings } from './hit-list-setup.ts';
import { at, move } from './input-setup.ts';

/** Of the 120 made-up days, by the days before the newest one. */
const dayAt = (back: number) => new Date(FIRST + (119 - back) * DAY).toISOString().slice(0, 10);
const timeAt = (back: number) => FIRST + (119 - back) * DAY + 15 * 3_600_000;

const dialog = (page: Page) => page.getByRole('dialog', { name: /AAPL$/ });
const button = (page: Page) => page.getByRole('button', { name: 'Events', exact: true });
const rows = (page: Page) => dialog(page).getByRole('listitem').getByRole('button');
const label = (page: Page) => page.locator('[data-part=event-label]');
const isOpen = (page: Page) => api(page, (events) => events.isOpen);

/** The middle of a badge in the row. */
async function inRow(page: Page, back: number) {
  const { x, height } = await placeOf(page, back);
  return { x, y: height - 22 };
}
async function click(page: Page, { x, y }: { x: number; y: number }, options = {}) {
  await page.mouse.click(...(await at(page, x, y)), options);
}

test('a press on a sign tells about its event, and Escape gives the focus back to the chart', async ({ page }) => {
  await mountEvents(page, {});
  const price = await closeOf(page, 4);
  await api(page, (events, source) => events.update({ source }), [
    trade(timeAt(4), { price: 102.5, chartPrice: price, quantity: { units: 3, unit: 'shares' } }),
  ]);
  const { x, y } = await placeOf(page, 4, price);
  await click(page, { x, y: y + 7 });
  await expect(dialog(page).getByRole('heading', { name: 'Bought 3 shares at 102.50' })).toBeFocused();
  await expect(dialog(page)).toContainText('Trades · AAPL');
  await expect(dialog(page)).toContainText('Apr 26, 2026, 15:00 UTC');
  await expect(dialog(page)).toContainText('Price paid102.50');
  await expect(dialog(page)).toContainText(`Price on this chart${price}`);
  await expect(dialog(page).getByRole('button', { name: 'Back' })).toBeHidden();
  expect(await isOpen(page)).toBe(true);
  await page.keyboard.press('Escape');
  await expect(dialog(page)).toBeHidden();
  expect(await isOpen(page)).toBe(false);
  await expect(page.locator('[aria-roledescription=chart]')).toBeFocused();
});

test('a count opens each execution by itself, and Back goes to the same one', async ({ page, browserName }) => {
  const tab = browserName === 'webkit' ? 'Alt+Tab' : 'Tab';
  await mountEvents(page, {
    source: [
      trade(timeAt(4), { id: 'a' }),
      trade(timeAt(4), { id: 'b' }),
      trade(timeAt(4), { id: 'c', side: 'sell' }),
      news(dayAt(2)),
    ],
  });
  await click(page, await inRow(page, 4));
  await expect(dialog(page).getByRole('heading', { name: 'Trades: 3' })).toBeFocused();
  await expect(rows(page)).toHaveCount(3);
  await expect(rows(page).first()).toHaveAccessibleName(
    'AAPL, Trades, Bought 3 shares at 102.50, Apr 26, 2026, 15:00 UTC',
  );
  await page.keyboard.press(tab);
  await expect(rows(page).first()).toBeFocused();
  await page.keyboard.press('ArrowDown');
  await page.keyboard.press('Enter');
  await expect(dialog(page).getByRole('heading', { name: 'Bought 3 shares at 102.50' })).toBeFocused();
  await dialog(page).getByRole('button', { name: 'Back' }).press('Enter');
  await expect(rows(page).nth(1)).toBeFocused();
  // Tab stays in the dialog and the list is one stop: then come "Close" and the first one again.
  await page.keyboard.press(tab);
  await expect(dialog(page).getByRole('button', { name: 'Close' })).toBeFocused();
});

test('"Events" lists what is in sight, what waits for a bar, what comes and what has no date', async ({ page }) => {
  const pending = {
    symbolId: 'AAPL',
    id: 'pending',
    kind: 'earnings',
    time: null,
    period: 'the third quarter',
  } as const;
  await mountEvents(page, {
    source: [
      // For the page it is still the last week of 2026.
      news('2027-01-08', { title: 'Soon' }),
      pending,
      news('2026-05-02', { title: 'Weekend' }),
      news(dayAt(2), { title: 'Now' }),
      news(dayAt(100), { title: 'Long ago' }),
    ],
  });
  await button(page).click();
  await expect(button(page)).toHaveAttribute('aria-expanded', 'true');
  const lists = dialog(page).getByRole('list');
  await expect(rows(page)).toHaveCount(4);
  for (const [i, [name, title]] of [
    ['In view', 'Now'],
    ['No bar yet', 'Weekend'],
    ['Upcoming', 'Soon'],
    ['Date pending', 'Earnings for the third quarter'],
  ].entries()) {
    await expect(lists.nth(i)).toHaveAccessibleName(name!);
    await expect(lists.nth(i)).toContainText(title!);
  }
  await page.keyboard.press('Escape');
  await expect(button(page)).toBeFocused();
});

test('a server without the days that come shows those in sight, and the list says it and has "Retry"', async ({
  page,
}) => {
  await mountEvents(page, {});
  const shown = news(dayAt(70), { title: 'Long ago' });
  await page.evaluate(
    ({ shown, end }) => {
      const it = { isWhole: false };
      Object.assign(window, { it });
      (window.chart.chart.modules as unknown as { events: EventsApi }).events.update({
        source: {
          getEvents({ to }) {
            if (to > end && !it.isWhole) {
              throw new Error('No calendar');
            }
            return [shown];
          },
        },
      });
    },
    { shown, end: timeAt(-5) },
  );
  for (let i = 0; i < 6; i++) {
    await page.mouse.move(...(await at(page, 100, 150)));
    await page.mouse.down();
    await page.mouse.move(...(await at(page, 600, 150)), { steps: 3 });
    await page.mouse.up();
  }
  await button(page).click();
  await expect(dialog(page)).toContainText('Upcoming events unavailable');
  await expect(page.locator('span', { hasText: 'Events unavailable' })).toHaveCount(0);
  await page.evaluate(() => void Object.assign((window as unknown as { it: object }).it, { isWhole: true }));
  await settled(page);
  await dialog(page).getByRole('button', { name: 'Retry' }).click();
  await expect(dialog(page)).not.toContainText('Upcoming events unavailable');
  await expect(dialog(page).getByRole('button', { name: 'Retry' })).toBeHidden();
});

test('a kind that is switched off is gone from the chart and the list, and its switch brings it back', async ({
  page,
}) => {
  await mountEvents(page, { source: [news(dayAt(2)), dividend(dayAt(2), { id: 'other' })] });
  await button(page).click();
  await settled(page);
  const newsSwitch = dialog(page).getByRole('switch', { name: 'News' });
  await newsSwitch.click();
  await expect(rows(page)).toHaveCount(1);
  expect(await api(page, (events) => events.now.hidden)).toEqual(['news']);
  await page.keyboard.press('Escape');
  await click(page, await inRow(page, 2), { button: 'right' });
  await settled(page);
  await page.getByRole('menuitem', { name: 'Hide Dividends' }).click();
  expect(await api(page, (events) => events.now.hidden)).toEqual(['news', 'dividend']);
  await click(page, await inRow(page, 2));
  expect(await isOpen(page)).toBe(false);
  // Nothing is left on the chart, and still there is a way back.
  await button(page).click();
  await settled(page);
  await expect(dialog(page)).toContainText('No events here');
  await newsSwitch.click();
  await expect(rows(page)).toHaveCount(1);
});

test('without the choice of the trader there are no switches and nothing to hide', async ({ page }) => {
  await mountEvents(page, { source: [news(dayAt(2))] }, { chart: { fixed: ['events.hidden'] } });
  await click(page, await inRow(page, 2), { button: 'right' });
  await expect(page.getByRole('menuitem', { name: 'Open' })).toBeVisible();
  await expect(page.getByRole('menuitem', { name: /Hide/ })).toHaveCount(0);
  await page.keyboard.press('Escape');
  await button(page).click();
  await expect(rows(page)).toHaveCount(1);
  await expect(dialog(page).getByRole('switch')).toHaveCount(0);
});

test('10,000 executions of one bar are 200 pages', async ({ page }) => {
  test.slow(); // 199 presses
  await mountEvents(page, {});
  await page.evaluate((time) => {
    const source = Array.from({ length: 10_000 }, (_, i) => ({
      symbolId: 'AAPL',
      id: `${i}`,
      kind: 'trade' as const,
      side: 'buy' as const,
      time: time + i,
      price: 100 + (i % 7),
      quantity: { units: i + 1, unit: 'shares' },
    }));
    (window.chart.chart.modules as unknown as { events: { update(options: object): void } }).events.update({ source });
  }, timeAt(4));
  await click(page, await inRow(page, 4));
  await expect(dialog(page).getByRole('heading', { name: 'Trades: 10,000' })).toBeFocused();
  await expect(rows(page)).toHaveCount(50);
  await expect(dialog(page)).toContainText('1–50 of 10,000');
  const next = dialog(page).getByRole('button', { name: 'Next' });
  await next.focus();
  for (let i = 0; i < 199; i++) {
    await next.press('Enter');
  }
  await expect(dialog(page)).toContainText('9,951–10,000 of 10,000');
  await expect(rows(page).last()).toContainText('Bought 10,000 shares');
  await next.press('Enter');
  await expect(next).toBeFocused();
  await expect(dialog(page)).toContainText('9,951–10,000 of 10,000');
});

test('what is gone or corrected between a press and its release opens nothing', async ({ page }) => {
  await mountEvents(page, { source: [news(dayAt(2))] });
  const { x, y } = await inRow(page, 2);
  await move(page, x, y);
  await page.mouse.down();
  await api(page, (events, source) => events.update({ source }), [news(dayAt(2), { title: 'Another headline' })]);
  await page.mouse.up();
  await nextFrame(page);
  expect(await isOpen(page)).toBe(false);
});

test('an open event is corrected in place, and once it is gone the list says so', async ({ page }) => {
  await mountEvents(page, { source: [news(dayAt(2)), dividend(dayAt(3))] });
  await click(page, await inRow(page, 2));
  await expect(dialog(page).getByRole('heading', { name: 'A headline' })).toBeFocused();
  await api(page, (events, source) => events.update({ source }), [
    news(dayAt(2), { title: 'Another headline' }),
    dividend(dayAt(3)),
  ]);
  await expect(dialog(page).getByRole('heading', { name: 'Another headline' })).toBeFocused();
  await api(page, (events, source) => events.update({ source }), [dividend(dayAt(3))]);
  await expect(dialog(page).getByRole('status')).toHaveText('This event is gone');
  await expect(dialog(page).getByRole('heading', { name: 'Events' })).toBeFocused();
  await expect(rows(page)).toHaveCount(1);
  // Another company with nothing of this one in it.
  await page.evaluate(() => window.chart.chart.update({ symbol: 'MSFT' }));
  await expect(page.getByRole('dialog')).toHaveCount(0);
});

test('an event with the focus that its source takes back gives it to the next one, or to the one before', async ({
  page,
}) => {
  const trades = Array.from({ length: 60 }, (_, i) =>
    trade(dayAt(4), { id: `${i}`, quantity: { units: i + 1, unit: 'shares' } }),
  );
  await mountEvents(page, { source: trades });
  await api(page, (events) => events.open());
  await expect(rows(page)).toHaveCount(50);
  const names = await rows(page).evaluateAll((all) => all.map((each) => each.getAttribute('aria-label')!));
  let source = trades;
  const takeBack = async (name: string) => {
    const units = Number(/Bought (\d+)/.exec(name)![1]);
    source = source.filter(({ quantity }) => quantity.units !== units);
    await api(page, (events, source) => events.update({ source }), source);
  };
  const focused = () =>
    page.evaluate(() => {
      const row = document.activeElement!;
      const [own, list] = [row, row.closest('[role=list]')!.parentElement!].map((each) => each.getBoundingClientRect());
      const isSeen = own!.top >= list!.top - 1 && own!.bottom <= list!.bottom + 1;
      return [row.getAttribute('aria-label'), isSeen];
    });
  await rows(page).first().focus();
  await page.keyboard.press('End');
  await page.keyboard.press('ArrowUp');
  await takeBack(names[48]!);
  expect(await focused()).toEqual([names[49], true]);
  // The last one of all.
  source = source.slice(0, 20);
  await api(page, (events, source) => events.update({ source }), source);
  const left = await rows(page).evaluateAll((all) => all.map((each) => each.getAttribute('aria-label')!));
  await rows(page).last().focus();
  await takeBack(left.at(-1)!);
  expect(await focused()).toEqual([left.at(-2), true]);
});

test('a long text of an event is scrolled with the keyboard, and a short one is no stop for it', async ({
  page,
  browserName,
}) => {
  const lines = (count: number) =>
    Array.from({ length: count }, (_, i) => `Line ${i} of what the company says.`).join('\n');
  await mountEvents(page, { source: [news(dayAt(2), { detail: lines(90) }), news(dayAt(4), { detail: lines(2) })] });
  const tab = browserName === 'webkit' ? 'Alt+Tab' : 'Tab'; // to buttons too
  await click(page, await inRow(page, 2));
  await expect(dialog(page).getByRole('heading', { name: 'A headline' })).toBeFocused();
  const text = dialog(page).getByRole('region', { name: 'A headline' });
  await expect(text).toHaveCSS('outline-style', 'none');
  await page.keyboard.press(tab);
  await expect(text).toBeFocused();
  await expect(text).toHaveCSS('outline-style', 'solid');
  await page.keyboard.press('End');
  const left = () => text.evaluate((each) => each.scrollHeight - each.clientHeight - each.scrollTop);
  await expect.poll(left).toBeLessThan(5);
  // In a corrected one that is short the focus is not lost, and then it is no stop any more.
  await api(page, (events, source) => events.update({ source }), [
    news(dayAt(2), { title: 'Another headline', detail: lines(2) }),
    news(dayAt(4), { detail: lines(2) }),
  ]);
  await expect(dialog(page).getByRole('region', { name: 'Another headline' })).toBeFocused();
  await page.keyboard.press('Escape');
  await click(page, await inRow(page, 4));
  await expect(dialog(page).getByRole('heading', { name: 'A headline' })).toBeFocused();
  await expect(dialog(page)).toContainText('Line 1 of what');
  await expect(dialog(page).getByRole('region')).toHaveCount(0);
  await page.keyboard.press(tab);
  await expect(dialog(page).getByRole('button', { name: 'Close' })).toBeFocused();
});

test('beside something else that can be pressed the trader is asked which one is meant', async ({ page }) => {
  await mountEvents(page, {}, {}, { line: 103 });
  const { x, y } = await placeOf(page, 4, 103);
  await api(page, (events, source) => events.update({ source }), [trade(timeAt(4), { price: 103, side: 'sell' })]);
  await click(page, { x, y: y - 3 });
  await expect(items(page)).toHaveText(['Sold 3 shares at 103.00', 'Line']);
  await settled(page);
  await items(page).first().click();
  await expect(severalThings(page)).toHaveCount(0);
  await expect(dialog(page).getByRole('heading', { name: 'Sold 3 shares at 103.00' })).toBeFocused();
});

test('the mouse on a sign gets a few words, and they go with it', async ({ page }) => {
  await mountEvents(page, { source: [news('2026-04-28'), dividend('2026-04-26')] });
  const [first, second] = [await inRow(page, 2), await inRow(page, 4)];
  await move(page, first.x, first.y);
  await expect(label(page)).toHaveText('A headlineApr 28, 2026');
  await expect(label(page)).toBeVisible();
  await move(page, second.x, second.y);
  await expect(label(page)).toHaveText('Dividend of 0.60 USDApr 26, 2026');
  await move(page, second.x, second.y - 60);
  await expect(label(page)).toBeHidden();
  await move(page, second.x, second.y);
  await expect(label(page)).toBeVisible();
  await page.mouse.down();
  await expect(label(page)).toBeHidden();
  await page.mouse.up();
  await expect(dialog(page)).toBeVisible();
});

test('all of it in Polish', async ({ page }) => {
  await mountEvents(
    page,
    { source: [trade(timeAt(4), { quantity: { units: 3, unit: 'akcje' } })] },
    {},
    { polish: true },
  );
  await page.getByRole('button', { name: 'Zdarzenia' }).click();
  await expect(dialog(page).getByRole('switch', { name: 'Transakcje' })).toBeVisible();
  await expect(dialog(page).getByRole('list', { name: 'Na ekranie' })).toContainText('Kupno: 3 akcje po 102,50');
});

test('`controls: false` takes away the button and the item in the context menu, and the page opens the list', async ({
  page,
}) => {
  const inMenu = async () => {
    await click(page, { x: 300, y: 40 }, { button: 'right' });
    await expect(page.getByRole('menuitem', { name: /^Copy price/ })).toBeVisible();
    const count = await page.getByRole('menuitem', { name: 'Events', exact: true }).count();
    await page.keyboard.press('Escape');
    return count;
  };
  await mountEvents(page, { source: [news(dayAt(2))], controls: false });
  await expect(button(page)).toHaveCount(0);
  expect(await inMenu()).toBe(0);
  await api(page, (events) => events.open());
  await expect(rows(page)).toHaveCount(1);
  await api(page, (events) => events.close());
  await expect(dialog(page)).toBeHidden();
  await api(page, (events) => events.update({ controls: true }));
  await expect(button(page)).toBeVisible();
  expect(await inMenu()).toBe(1);
  await api(page, (events) => events.update({ controls: false }));
  expect(await inMenu()).toBe(0);
});
