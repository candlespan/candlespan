// The panel of examples/gallery/built-intervals: the minutes that the exchange has sent, and the candle that the chart shows.
import { expect, test, type Page } from '@playwright/test';

// It is 13:04:45 at the exchange, and the last five minutes that were complete at the start are those from 12:55 on.
const NOW = Date.UTC(2026, 11, 28, 10, 4, 45);
const warnings: string[] = [];
const errors: string[] = [];

const caption = (page: Page) => page.locator('#candle');
const told = (page: Page) => page.locator('#told');
const frame = (page: Page) => page.clock.runFor(60);
const minutes = (page: Page) =>
  page
    .locator('#minutes tbody tr')
    .evaluateAll((rows) => rows.map((row) => [...row.children].map((cell) => cell.textContent!)));
const candle = (page: Page) => page.locator('#minutes tfoot tr').last().locator('td').allTextContents();

async function open(page: Page): Promise<void> {
  errors.length = warnings.length = 0;
  page.on('pageerror', (error) => void errors.push(String(error)));
  page.on('console', (message) => {
    if (message.type() === 'error') {
      errors.push(message.text());
    }
    if (message.text().includes('candlespan:')) {
      warnings.push(message.text());
    }
  });
  await page.clock.install({ time: NOW - 4 * 60_000 });
  await page.goto('/examples/gallery/built-intervals/');
  await expect(caption(page)).toHaveText('5m, 12:55 to 13:00: 5 × 1m', { timeout: 15_000 });
  await page.clock.pauseAt(NOW);
}
async function pick(page: Page, interval: string): Promise<void> {
  await page.getByRole('button', { name: /^Interval, / }).click();
  await page.getByRole('menuitemradio', { name: interval, exact: true }).click();
  await expect(async () => {
    await frame(page);
    await expect(caption(page)).toContainText(`${interval}`, { timeout: 200 });
  }).toPass();
}

test.afterEach(() => expect(errors).toEqual([]));

test('five minutes make the candle, and a corrected minute is not added twice', async ({ page }) => {
  await open(page);
  const rows = await minutes(page);
  expect(rows.map(([time]) => time)).toEqual(['12:55', '12:56', '12:57', '12:58', '12:59']);
  expect(rows.map((row) => row[5])).toEqual(['2', '3', '5', '7', '11']);
  const prices = (column: number) => rows.map((row) => Number(row[column]));
  const byHand = [prices(1)[0]!, Math.max(...prices(2)), Math.min(...prices(3)), prices(4).at(-1)!].map((price) =>
    price.toFixed(2),
  );
  expect(await candle(page)).toEqual([...byHand, '28']);

  // Each press changes the last minute, and the next one takes it back.
  for (const [minute, before, after] of [
    [13, 28, 30],
    [11, 30, 28],
  ]) {
    await page.getByRole('button', { name: 'Update last minute' }).click();
    await expect(async () => {
      await frame(page);
      await expect(told(page)).toHaveText(
        `The last minute has a volume of ${minute} now. The candle had ${before}, and has ${after}.`,
        { timeout: 200 },
      );
    }).toPass();
    expect((await minutes(page)).at(-1)![5]).toBe(String(minute));
    expect(await candle(page)).toEqual([...byHand, String(after)]);
  }
  expect(warnings).toEqual([]);

  // Of the open candle each trade sends the newest minute again, and the volume is still that of its minutes.
  await page.getByRole('button', { name: 'The next candle' }).click();
  for (let i = 0; i < 6; i++) {
    await page.clock.fastForward(500);
  }
  await expect(async () => {
    await frame(page);
    expect(Number((await candle(page)).at(-1))).toBe(
      (await minutes(page)).reduce((sum, row) => sum + Number(row[5]), 0),
    );
  }).toPass();
});

test('a press on a candle, and the arrows, show its minutes. An hour begins with the session, and the last one is short', async ({
  page,
}) => {
  await open(page);
  await page.getByRole('button', { name: 'The next candle' }).click();
  // Minute 13:00 belongs to the next one. The clock has leapt, so there are minutes without a trade, and those have no bar.
  await expect(caption(page)).toHaveText(/^5m, 13:00 to 13:05: \d × 1m$/);
  await expect(page.getByRole('button', { name: 'The next candle' })).toBeDisabled();
  const box = (await page.locator('#chart').boundingBox())!;
  await page.mouse.click(box.x + box.width / 2, box.y + box.height / 2);
  await expect(caption(page)).toHaveText(/^5m, (?!13:00|12:55)\d\d:\d[05] to \d\d:\d[05]: 5 × 1m$/);

  await pick(page, '1h');
  await expect(caption(page)).toHaveText(/^1h, 12:30 to 13:05: 3\d × 1m$/);
  const earlier = page.getByRole('button', { name: 'The candle before' });
  for (const text of ['11:30 to 12:30: 60', '10:30 to 11:30: 60', '09:30 to 10:30: 60', '15:30 to 16:00: 30']) {
    await earlier.click();
    await expect(caption(page)).toHaveText(`1h, ${text} × 1m`);
  }
  await pick(page, '1W');
  await expect(caption(page)).toHaveText(/× 1D$/);
  await pick(page, '1D');
  await expect(caption(page)).toHaveText('1D comes from the exchange as it is');
  await expect(page.locator('#minutes')).toBeHidden();
  expect(warnings).toEqual([]);
});

test('without the hours only the intervals of the exchange are left, and they come back', async ({ page }) => {
  await open(page);
  const hide = page.getByRole('checkbox', { name: 'Hide session hours' });
  await hide.check();
  await expect(async () => {
    await frame(page);
    await expect(page.locator('#note')).toHaveText(
      'Without its hours nobody knows when the first candle of a day begins. The chart offers what the exchange has: 1m, 1D.',
      { timeout: 200 },
    );
  }).toPass();
  await expect(page.getByRole('button', { name: 'Interval, 1 minute' })).toBeVisible();
  await expect(caption(page)).toHaveText('1m comes from the exchange as it is');
  // The console names each interval once.
  expect(warnings.map((text) => /candlespan: (\w+) of "ACME" is not built/.exec(text)?.[1])).toEqual([
    '5m',
    '15m',
    '1h',
    '4h',
    '1W',
  ]);
  await hide.uncheck();
  await expect(async () => {
    await frame(page);
    await expect(caption(page)).toHaveText('5m, 12:55 to 13:00: 5 × 1m', { timeout: 200 });
  }).toPass();
  await expect(page.locator('#note')).toBeEmpty();
});
