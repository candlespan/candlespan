// The example examples/gallery/csv-candlestick-chart: the numbers of the rows are those of the chart, and a wrong file changes nothing.
import { expect, test, type Page } from '@playwright/test';

const errors: string[] = [];
const legend = (page: Page) => page.locator('[data-part=legend]');
const volumeRow = (page: Page) => page.locator('[data-part=legend-row]').filter({ hasText: 'Volume' });
const result = (page: Page) => page.getByRole('status').and(page.locator('#result'));
const field = (page: Page) => page.getByRole('textbox', { name: 'Rows of the file' });
const press = (page: Page, name: string) => page.getByRole('button', { name, exact: true }).click();
const inSeconds = (page: Page) => page.getByRole('checkbox', { name: 'Times are in seconds' });
const inLegend = (open: string, high: string, low: string, close: string) =>
  new RegExp(`Open\\s*${open}\\s*High\\s*${high}\\s*Low\\s*${low}\\s*Close\\s*${close}`);

const [HEADER, FIRST, SECOND, THIRD] = [
  'time,open,high,low,close,volume',
  '1767261600000,100,103,99,102,12',
  '1767261660000,102,105,101,104,8',
  '1767261720000,104,104,100,101,15',
];
const GOOD = 'Rows: 3. First: 2026-01-01 10:00 UTC. Last: 2026-01-01 10:02 UTC. One bar: 1m.';

test.beforeEach(async ({ page }) => {
  errors.length = 0;
  page.on('pageerror', (error) => void errors.push(String(error)));
  page.on(
    'console',
    (message) =>
      /error|warning/.test(message.type()) && message.text().includes('candlespan') && errors.push(message.text()),
  );
  await page.goto('/examples/gallery/csv-candlestick-chart/');
  await expect(legend(page)).toContainText(inLegend('104.00', '104.00', '100.00', '101.00'), { timeout: 15_000 });
});
test.afterEach(() => expect(errors).toEqual([]));

/** The bar in the middle of the sample. */
async function middle(page: Page): Promise<void> {
  await page.locator('[aria-roledescription=chart]').focus();
  await page.keyboard.press('Shift+ArrowLeft');
  await page.keyboard.press('Shift+ArrowLeft');
}

test('the sample: each number of a row is in the legend, and the chart does not claim to be live', async ({ page }) => {
  await expect(field(page)).toHaveValue([HEADER, FIRST, SECOND, THIRD, ''].join('\n'));
  await expect(result(page)).toHaveText(GOOD);
  await expect(page.getByText('Historical file, no live updates.')).toBeVisible();
  await expect(page.locator('#chart').getByRole('status')).toHaveText('Not live');
  await middle(page);
  await expect(legend(page)).toContainText(inLegend('102.00', '105.00', '101.00', '104.00'));
  await expect(volumeRow(page)).toHaveText(/Volume\s*8$/);
});

test('seconds give the same bars, and a changed close is drawn', async ({ page }) => {
  await press(page, 'Use seconds');
  await expect(inSeconds(page)).toBeChecked();
  await expect(field(page)).toHaveValue(/^1767261660,102/m);
  await expect(result(page)).toHaveText(GOOD);
  await inSeconds(page).uncheck();
  await press(page, 'Plot');
  await expect(result(page)).toContainText('1970-01-21');

  await press(page, 'Load sample');
  await field(page).fill([HEADER, FIRST, SECOND, THIRD.replace(',101,', ',102.125,')].join('\n'));
  await press(page, 'Plot');
  await expect(legend(page)).toContainText(inLegend('104.000', '104.000', '100.000', '102.125'));
});

test('a duplicate time names both lines, and the last good chart stays', async ({ page }) => {
  await press(page, 'Try duplicate time');
  await expect(result(page)).toHaveText(
    'Line 3, column "time": line 2 has the same time, 2026-01-01 10:00 UTC. The chart still shows the last good rows.',
  );
  await expect(field(page)).toHaveAttribute('aria-invalid', 'true');
  await middle(page);
  await expect(legend(page)).toContainText(inLegend('102.00', '105.00', '101.00', '104.00'));
  await press(page, 'Load sample');
  await expect(result(page)).toHaveText(GOOD);
  await expect(field(page)).toHaveAttribute('aria-invalid', 'false');
});

test('without the column "volume" there is no pane for it, and "Reset" takes everything away', async ({ page }) => {
  await expect(volumeRow(page)).toHaveText(/Volume\s*15$/);
  await field(page).fill([HEADER, FIRST, SECOND, THIRD].map((line) => line.replace(/,\w+$/, '')).join('\n'));
  await press(page, 'Plot');
  await expect(legend(page)).toContainText(inLegend('104.00', '104.00', '100.00', '101.00'));
  await expect(volumeRow(page)).toHaveCount(0);
  await press(page, 'Reset');
  await expect(legend(page)).toHaveCount(0);
  await expect(field(page)).toHaveValue('');
  await press(page, 'Plot');
  await expect(result(page)).toHaveText('There are no rows.');
});

test('a file as Excel saves it, one that is no text, and one that is too large', async ({ page }) => {
  const choose = async (buffer: Buffer) => {
    const chooser = page.waitForEvent('filechooser');
    await press(page, 'Choose a file');
    await (await chooser).setFiles({ name: 'rows.csv', mimeType: 'text/csv', buffer });
  };
  await choose(Buffer.from(`\uFEFF${[HEADER, FIRST, SECOND].join('\r\n')}\r\n`));
  await expect(result(page)).toHaveText(
    'Rows: 2. First: 2026-01-01 10:00 UTC. Last: 2026-01-01 10:01 UTC. One bar: 1m.',
  );
  await expect(legend(page)).toContainText(inLegend('102.00', '105.00', '101.00', '104.00'));
  await choose(Buffer.from(`\uFEFF${HEADER}`, 'utf16le'));
  await expect(result(page)).toContainText('This is not a text file in UTF-8.');
  await choose(Buffer.alloc(2_100_000, 'x'));
  await expect(result(page)).toHaveText(
    'The file has 2.1 MB. The limit is 2 MB. The chart still shows the last good rows.',
  );
  await expect(legend(page)).toContainText(inLegend('102.00', '105.00', '101.00', '104.00'));
});

test('nothing of the rows leaves the browser, and none of it is HTML', async ({ page }) => {
  const sent: string[] = [];
  page.on('request', (request) => void sent.push(`${request.url()} ${request.postData() ?? ''}`));
  page.on('websocket', (socket) => {
    sent.push(socket.url());
    socket.on('framesent', ({ payload }) => void sent.push(String(payload)));
  });
  await field(page).fill([HEADER, FIRST, SECOND.replace(',104,', ',104.7531,')].join('\n'));
  await press(page, 'Plot');
  await expect(legend(page)).toContainText('104.7531');
  await field(page).fill([HEADER, '<img src=/leak-7531>,1,1,1,1,1'].join('\n'));
  await press(page, 'Plot');
  await expect(result(page)).toContainText('"<img src=/leak-7531>" is not a number');
  await expect(page.locator('img')).toHaveCount(0);
  expect(await page.evaluate(() => JSON.stringify([{ ...localStorage }, { ...sessionStorage }, document.cookie]))).toBe(
    '[{},{},""]',
  );
  expect(sent).toEqual([]);
});

test('on a phone everything fits, and the keyboard is enough', async ({ page, browserName }) => {
  await page.setViewportSize({ width: 390, height: 844 });
  await press(page, 'Load sample');
  expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBe(390);
  const chart = (await page.locator('#chart').boundingBox())!;
  expect(chart.height).toBeGreaterThanOrEqual(300);
  expect(chart.y + chart.height).toBeLessThanOrEqual(844);
  await field(page).focus();
  // Safari goes to buttons with Option and Tab.
  for (const name of [
    'Plot',
    'Choose a file',
    'Times are in seconds',
    'Load sample',
    'Use seconds',
    'Try duplicate time',
  ]) {
    await page.keyboard.press(browserName === 'webkit' ? 'Alt+Tab' : 'Tab');
    await expect(page.getByRole(name.startsWith('Times') ? 'checkbox' : 'button', { name, exact: true })).toBeFocused();
  }
  await page.keyboard.press('Enter');
  await expect(result(page)).toContainText('Line 3, column "time": line 2 has the same time');
});
