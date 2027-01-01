// The example examples/gallery/websocket-reconnect: the prices that its page and its article promise.
import { expect, test, type Page } from '@playwright/test';

const errors: string[] = [];

async function open(page: Page): Promise<void> {
  errors.length = 0;
  page.on('pageerror', (error) => void errors.push(String(error)));
  page.on('console', (message) => message.type() === 'error' && errors.push(message.text()));
  await page.clock.install();
  await page.goto('/examples/gallery/websocket-reconnect/');
  await expect(button(page, 'Disconnect')).toBeEnabled();
}
const button = (page: Page, name: string) => page.getByRole('button', { name, exact: true });
const press = (page: Page, name: string) => button(page, name).click();
/** The candles from 10:00 on, by column: 2 is the server, 3 its answer and 4 the chart. */
const column = (page: Page, n: number) => page.locator(`#rows tr > :nth-child(${n})`);
const inChart = (page: Page) => column(page, 4);
/** The chart itself says its price to a screen reader. */
const chart = (page: Page, price: string) => page.getByRole('group', { name: new RegExp(`^ACME, 1m, ${price}`) });
const notLive = (page: Page) => page.locator('#chart').getByText('Not live').first();
const log = (page: Page) => page.locator('#log li');

test.afterEach(() => expect(errors).toEqual([]));

test('the history brings the missed candles and the last close of the open one, and the newer live price stays', async ({
  page,
}) => {
  await open(page);
  await expect(page.locator('#rows th')).toHaveText(['10:00', '10:01', '10:02', '10:03']);
  await expect(inChart(page)).toHaveText(['102', '–', '–', '–']);
  await expect(button(page, 'Reconnect')).toBeDisabled();

  await press(page, 'Disconnect');
  await expect(notLive(page)).toBeVisible();
  await press(page, 'Advance two minutes');
  await expect(column(page, 2)).toHaveText(['103', '101', '104', '104']);
  await expect(inChart(page)).toHaveText(['102, old', 'missing', 'missing', 'missing']);
  await expect(chart(page, '102.00')).toBeVisible();

  await press(page, 'Reconnect');
  await expect(column(page, 2)).toHaveText(['103', '101', '104', '105']);
  await expect(column(page, 3)).toHaveText(['103', '101', '104', '104']);
  await expect(page.locator('#answer')).toHaveText('History, on its way');
  await expect(page.locator('#state')).toHaveText('Connection: open. Chart: not live.');
  await expect(inChart(page)).toHaveText(['102, old', 'missing', 'missing', 'missing']);

  await press(page, 'Release history');
  await expect(inChart(page)).toHaveText(['103', '101', '104', '105']);
  await expect(chart(page, '105.00')).toBeVisible();
  await expect(page.locator('#state')).toHaveText('Connection: open. Chart: live.');
  await expect(page.locator('#next')).toContainText('Repaired. From 10:00 on the chart has 103, 101, 104, 105.');
  await expect(log(page).filter({ hasText: 'newest 100 bars' })).toHaveCount(1);
});

test('after three failed requests the new price is there, not live, and the next answer fills the hole', async ({
  page,
}) => {
  await open(page);
  await press(page, 'Three requests fail');
  for (const name of ['Disconnect', 'Advance two minutes', 'Reconnect']) {
    await press(page, name);
  }
  const failed = log(page).filter({ hasText: 'That request fails.' });
  await expect(failed).toHaveCount(1);
  await expect(inChart(page)).toHaveText(['102, old', 'missing', 'missing', 'missing']);
  await page.clock.runFor(3000);
  await expect(failed).toHaveCount(3);
  await expect(inChart(page)).toHaveText(['102, old', 'missing', 'missing', '105']);
  await expect(notLive(page)).toBeVisible();
  await expect(button(page, 'Release history')).toBeDisabled();
  await page.clock.runFor(4000);
  await press(page, 'Release history');
  await expect(inChart(page)).toHaveText(['103', '101', '104', '105']);
  await expect(page.locator('#state')).toHaveText('Connection: open. Chart: live.');
  await expect(failed).toHaveCount(3);
});

test('an answer that nobody lets go arrives after 20 seconds, and a reset ends the subscription and what is on its way', async ({
  page,
}) => {
  await open(page);
  const steps = ['Disconnect', 'Advance two minutes', 'Reconnect'];
  for (const name of steps) {
    await press(page, name);
  }
  await page.clock.runFor(20_000);
  await expect(inChart(page)).toHaveText(['103', '101', '104', '105']);

  await press(page, 'Reset');
  for (const name of steps) {
    await press(page, name);
  }
  await press(page, 'Reset');
  await expect(log(page).first()).toHaveText('The chart ends its subscription.');
  await expect(inChart(page)).toHaveText(['102', '–', '–', '–']);
  await page.clock.runFor(60_000);
  await expect(inChart(page)).toHaveText(['102', '–', '–', '–']);
  await expect(page.locator('#chart > div')).toHaveCount(1);
  // The old chart asks for nothing any more: what is in the list belongs to the new one.
  await expect(log(page).filter({ hasText: 'subscription' })).toHaveCount(1);
  await expect(log(page).filter({ hasText: '10:03' })).toHaveCount(0);
});

test('with the keyboard, on a phone', async ({ page, browserName }) => {
  await page.setViewportSize({ width: 390, height: 780 });
  await open(page);
  await button(page, 'Disconnect').focus();
  for (const [name, key] of [
    ['Disconnect', 'Enter'],
    ['Advance two minutes', 'Space'],
    ['Reconnect', 'Enter'],
    ['Release history', 'Enter'],
  ] as const) {
    await expect(button(page, name)).toBeFocused();
    await expect(button(page, name)).toBeEnabled();
    await page.keyboard.press(key);
    await page.keyboard.press(browserName === 'webkit' ? 'Alt+Tab' : 'Tab');
  }
  await expect(page.getByRole('status').filter({ hasText: 'Repaired.' })).toBeVisible();
  expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBe(390);
});
