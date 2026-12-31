import { expect, test, type Page } from '@playwright/test';
import { fakeBinance, PRICES } from '../examples-binance.ts';
import { openList } from './chart-setup.ts';
import { setToday } from './scales-setup.ts';

// The page of `npm run dev`, with answers of Binance from a fixture.

const KEY = 'candlespan/example/chart/c0';

const cell = (page: Page, index = 0) => page.locator('#charts > div').nth(index);
const save = (page: Page, text: string) =>
  page.addInitScript(([key, text]) => localStorage.setItem(key!, text!), [KEY, text]);

/** Opens the page. Returns the fixture, the errors that the page reported and those that it did not catch. */
async function open(page: Page, query = '') {
  const reported: string[] = [];
  const errors: string[] = [];
  page.on('console', async (message) => {
    // The browser warns of its own things too, without an argument.
    if (message.type() === 'warning') {
      reported.push(...(await Promise.all(message.args().map((arg) => arg.evaluate((error) => String(error))))));
    }
  });
  page.on('pageerror', (error) => errors.push(String(error)));
  const binance = await fakeBinance(page);
  await page.goto(`/examples/${query}`);
  await loaded(page);
  return { binance, reported, errors };
}

/** Every module of each chart is there. They come one after another, file by file: on a slow machine that takes longer than an `expect` waits. */
async function loaded(page: Page): Promise<void> {
  const isLoaded = async () => {
    const all = await rows(page);
    return all.length > 0 && all.every((row) => row && !row.includes(': loading'));
  };
  await expect.poll(isLoaded, { timeout: 40_000 }).toBe(true);
}

async function reload(page: Page): Promise<void> {
  await page.reload();
  await loaded(page);
}

/** Symbol, interval and price of each chart, as a screen reader is told. */
const names = (page: Page) =>
  page
    .locator('[aria-roledescription=chart]')
    .evaluateAll((charts) => charts.map((chart) => chart.getAttribute('aria-label')));
const nameOf = (symbol: string, interval: string) =>
  `${symbol}, ${interval}, ${PRICES[symbol]!.toLocaleString('en-US', { minimumFractionDigits: 2 })}`;

/** What the legend of each chart has besides the prices. */
const rows = (page: Page) =>
  page
    .locator('#charts > div')
    .evaluateAll((cells) =>
      cells.map((cell) =>
        [...cell.querySelectorAll('[data-part=legend-row]')]
          .map((row) => row.firstElementChild!.textContent)
          .join(', '),
      ),
    );

async function add(page: Page, name: string, index = 0): Promise<void> {
  await cell(page, index).getByRole('button', { name: 'Indicators', exact: true }).click();
  await page.getByRole('menuitem', { name: new RegExp(`^${name}\\b`) }).click();
}

async function pick(page: Page, text: string, symbol: string, index = 0): Promise<void> {
  await cell(page, index).getByRole('combobox').fill(text);
  await page.getByRole('option', { name: symbol }).click();
}

test('an indicator with its settings and the symbol are there again after a reload', async ({ page }) => {
  const { reported, errors } = await open(page);
  await expect.poll(() => names(page)).toEqual([nameOf('BTCUSDT', '1m')]);
  await cell(page).getByRole('button', { name: 'Indicators', exact: true }).click();
  await expect(page.getByRole('menuitem')).toHaveText([/^SMA/, /^EMA/, /^RSI/, /^MACD/]);
  await page.keyboard.press('Escape');
  await add(page, 'SMA');
  await openList(page);
  await page.getByRole('button', { name: 'Settings of SMA 20' }).focus();
  await page.keyboard.press('Enter');
  await page.getByLabel('Length').fill('50');
  await pick(page, 'eth', 'ETHUSDT');
  await expect.poll(() => rows(page)).toEqual(['SMA 50, Volume']);
  // WebKit fails a request that a reload ends, and the page still hears of it.
  await expect.poll(() => names(page)).toEqual([nameOf('ETHUSDT', '1m')]);
  await reload(page);
  await expect.poll(() => names(page)).toEqual([nameOf('ETHUSDT', '1m')]);
  await expect.poll(() => rows(page)).toEqual(['SMA 50, Volume']);
  expect([reported, errors]).toEqual([[], []]);
});

test('a symbol is compared in percent, is there again after a reload, and can be removed', async ({ page }) => {
  const { reported, errors } = await open(page);
  await expect.poll(() => rows(page)).toEqual(['Volume']);
  await cell(page).getByRole('button', { name: 'Compare', exact: true }).click();
  await page.getByRole('combobox', { name: 'Add a symbol to compare' }).fill('eth');
  await page.getByRole('option', { name: 'ETHUSDT' }).click();
  const compared = [expect.stringMatching(/^% since the close of .+, ETHUSDT, Volume$/)];
  await expect.poll(() => rows(page)).toEqual(compared);
  // Not while it still loads: WebKit fails a request that a reload ends, and the page hears of it.
  await expect(page.locator('[data-part=legend-row]', { hasText: 'ETHUSDT' })).toContainText('3,000.00');
  // The symbol of the chart is still its own one.
  expect(await names(page)).toEqual([nameOf('BTCUSDT', '1m')]);
  expect(reported).toEqual([]);
  await reload(page);
  await expect.poll(() => rows(page)).toEqual(compared);
  // Of the page that is gone: Firefox fails what it still asked for when its live prices came.
  reported.length = 0;
  await cell(page).getByRole('button', { name: 'Compare', exact: true }).click();
  await page.getByRole('option', { name: 'Remove ETHUSDT' }).click();
  await expect.poll(() => rows(page)).toEqual(['ETHUSDT removed, Volume']);
  expect([reported, errors]).toEqual([[], []]);
});

test('the interval is picked in the chart, and is there again after a reload', async ({ page }) => {
  const { reported, errors } = await open(page);
  await expect.poll(() => names(page)).toEqual([nameOf('BTCUSDT', '1m')]);
  await cell(page).getByRole('button', { name: 'Interval, 1 minute' }).click();
  await page.getByRole('menuitemradio', { name: '1h' }).click();
  await expect.poll(() => names(page)).toEqual([nameOf('BTCUSDT', '1h')]);
  await reload(page);
  await expect.poll(() => names(page)).toEqual([nameOf('BTCUSDT', '1h')]);
  expect([reported, errors]).toEqual([[], []]);
});

test('an address with an interval that nobody has', async ({ page }) => {
  const { errors } = await open(page, '?symbol=ethusdt&interval=soon');
  await expect.poll(() => names(page)).toEqual([nameOf('ETHUSDT', '1m')]);
  expect(errors).toEqual([]);
});

test('a type is there again after a reload', async ({ page }) => {
  const { reported, errors } = await open(page);
  await expect.poll(() => names(page)).toEqual([nameOf('BTCUSDT', '1m')]);
  await page.getByRole('button', { name: 'Chart type: Candles' }).click();
  await page.getByRole('menuitemradio', { name: 'Line', exact: true }).click();
  await expect(page.getByRole('button', { name: 'Chart type: Line' })).toBeVisible();
  // All modules are there: WebKit reports an import that a reload cuts off.
  await expect.poll(() => rows(page)).toEqual(['Volume']);
  await reload(page);
  await expect.poll(() => names(page)).toEqual([nameOf('BTCUSDT', '1m')]);
  await expect(page.getByRole('button', { name: 'Chart type: Line' })).toBeVisible();
  expect([reported, errors]).toEqual([[], []]);
});

test('a trend line is there again after a reload, for its symbol only', async ({ page }) => {
  const { reported, errors } = await open(page);
  await expect.poll(() => names(page)).toEqual([nameOf('BTCUSDT', '1m')]);
  const tool = page.getByRole('button', { name: 'Trend line', exact: true });
  await tool.click();
  const box = (await page.locator('[aria-roledescription=chart]').boundingBox())!;
  const [x, y] = [box.x + box.width / 2, box.y + box.height / 2];
  await page.mouse.click(x - 100, y);
  await page.mouse.click(x + 100, y - 60);
  const bin = page.locator('[data-part=drawing-bar]');
  await expect(bin).toBeVisible();
  await reload(page);
  await expect.poll(() => names(page)).toEqual([nameOf('BTCUSDT', '1m')]);
  await expect(tool).toBeVisible();
  const select = async () => {
    await page.mouse.click(x, y - 30);
    await page.evaluate(() => new Promise(requestAnimationFrame));
  };
  await expect(async () => {
    await select();
    await expect(bin).toBeVisible({ timeout: 500 });
  }).toPass();
  await pick(page, 'eth', 'ETHUSDT');
  await expect.poll(() => names(page)).toEqual([nameOf('ETHUSDT', '1m')]);
  await expect(bin).toHaveCount(0);
  await select();
  await expect(bin).toHaveCount(0);
  expect([reported, errors]).toEqual([[], []]);
});

test('a logarithm is there again after a reload', async ({ page }) => {
  const { reported, errors } = await open(page);
  await expect.poll(() => rows(page)).toEqual(['Volume']);
  await page.getByRole('button', { name: 'Price scale: Linear' }).click();
  await page.getByRole('menuitemradio', { name: 'Logarithmic' }).click();
  await expect.poll(() => rows(page)).toEqual(['Log, Volume']);
  await reload(page);
  await expect.poll(() => rows(page)).toEqual(['Log, Volume']);
  await page.getByRole('button', { name: 'Price scale: Log' }).click();
  await expect(page.getByRole('menuitemradio', { name: 'Logarithmic', checked: true })).toHaveCount(1);
  expect([reported, errors]).toEqual([[], []]);
});

test('percent since a day is there again after a reload', async ({ page }) => {
  await setToday(page, '2026-03-12');
  const { reported, errors } = await open(page);
  await expect.poll(() => rows(page)).toEqual(['Volume']);
  await page.getByRole('button', { name: 'Price scale: Linear' }).click();
  await page.getByRole('menuitemradio', { name: 'Percent' }).click();
  await page.getByRole('button', { name: 'Price scale: Percent' }).click();
  await page.getByRole('menuitemradio', { name: 'From the start of a day' }).click();
  await expect(page.getByRole('gridcell', { name: 'Thursday, March 12, 2026' })).toBeFocused();
  await page.keyboard.press('Enter');
  const isThere = async () => {
    await page.getByRole('button', { name: /^Price scale/ }).click();
    await expect(page.getByRole('menuitemradio', { name: 'Percent', checked: true })).toHaveCount(1);
    await expect(
      page.getByRole('menuitemradio', { name: 'From the start of Mar 12, 2026', checked: true }),
    ).toHaveCount(1);
  };
  await isThere();
  // Once all older pages are there: a request that a reload ends would be reported.
  await expect.poll(async () => (await rows(page))[0]).toContain('since the close of');
  await reload(page);
  await isThere();
  expect([reported, errors]).toEqual([[], []]);
});

test('four charts have a list each, and show the symbol picked in one of them', async ({ page }) => {
  const { binance, reported, errors } = await open(page);
  await expect.poll(() => rows(page)).toEqual(['Volume']);
  await page.getByLabel('Charts').selectOption('4');
  await expect.poll(() => rows(page)).toEqual(Array(4).fill('Volume'));
  await pick(page, 'ETH', 'ETHUSDT', 2);
  await expect
    .poll(() => names(page))
    .toEqual(['1m', '15m', '1h', '1D'].map((interval) => nameOf('ETHUSDT', interval)));
  await add(page, 'RSI', 1);
  await add(page, 'EMA', 3);
  const own = ['Volume', 'Volume, RSI 14', 'Volume', 'EMA 20, Volume'];
  await expect.poll(() => rows(page)).toEqual(own);
  await page.getByLabel('Charts').selectOption('1');
  await expect.poll(() => rows(page)).toEqual(['Volume']);
  // Those of the other three ended with their charts.
  await expect.poll(() => binance.streams()).toEqual(['ethusdt@kline_1m']);
  await page.getByLabel('Charts').selectOption('4');
  await expect.poll(() => rows(page)).toEqual(own);
  expect([reported, errors]).toEqual([[], []]);
});

test('an error is on the page until what it is about works again', async ({ page }) => {
  let broken = 'nothing';
  const { errors } = await open(page);
  await page.route(
    ({ href }) => href.includes(broken),
    (route) => route.fulfill({ status: 500, headers: { 'access-control-allow-origin': '*' } }),
  );
  const alert = page.getByRole('alert');
  await expect.poll(() => names(page)).toEqual([nameOf('BTCUSDT', '1m')]);

  const setItem = await page.evaluateHandle(() => Storage.prototype.setItem);
  await page.evaluate(() => {
    Storage.prototype.setItem = () => {
      throw new Error('full');
    };
  });
  await add(page, 'RSI');
  await expect(alert).toContainText('"onSave" threw: This browser did not store it: full');

  broken = 'klines';
  await cell(page).getByRole('group', { name: 'Favorites' }).getByRole('button', { name: '1h' }).click();
  await expect(alert).toContainText('datafeed: Binance request failed (HTTP 500)');
  broken = 'nothing';
  await expect.poll(() => names(page)).toEqual([nameOf('BTCUSDT', '1h')]);
  await expect(alert).toContainText('"onSave" threw: This browser did not store it: full');

  broken = 'exchangeInfo';
  await cell(page).getByRole('combobox').fill('et');
  await expect(alert).toContainText('"symbolSearch": Binance request failed (HTTP 500)');
  broken = 'nothing';
  await pick(page, 'eth', 'ETHUSDT');
  await expect.poll(() => names(page)).toEqual([nameOf('ETHUSDT', '1h')]);
  await expect(alert).toContainText('"onSave" threw: This browser did not store it: full');

  await setItem.evaluate((write) => void (Storage.prototype.setItem = write));
  await add(page, 'EMA');
  await expect(alert).toBeHidden();
  expect(errors).toEqual([]);
});

test.describe('a saved text does not break the page', () => {
  const file = (active: unknown, version = 1) => JSON.stringify({ version, settings: { indicators: { active } } });
  const NOT_USED = '"saved.layout" is not used';
  const cases: [what: string, text: string, shown: string, reports: string[]][] = [
    ['is no JSON', '[{"id":', 'Volume', [NOT_USED]],
    ['is a list', '[5]', 'Volume', [NOT_USED]],
    ['has no list of indicators', file(5), 'Volume', ['The stored "active" is not used']],
    [
      'has an indicator that this page does not have, and an input that does not fit',
      file([
        { id: 'gone', key: 'a' },
        { id: 'rsi', key: 'b', inputs: { length: -1 } },
        { id: 'ema', key: 'c' },
      ]),
      'gone, EMA 20, Volume, RSI 14',
      ['Entry 0 of the saved list is not shown', 'Entry 1 of the saved list is shown with defaults'],
    ],
  ];
  for (const [what, text, shown, reports] of cases) {
    test(`that ${what}`, async ({ page }) => {
      await save(page, text);
      const { reported, errors } = await open(page);
      await expect.poll(() => names(page)).toEqual([nameOf('BTCUSDT', '1m')]);
      await expect.poll(() => rows(page)).toEqual([shown]);
      await add(page, 'RSI');
      await expect.poll(() => rows(page)).toEqual([`${shown}, RSI 14`]);
      await expect.poll(() => reported).toEqual(reports.map((text) => expect.stringContaining(text)));
      await expect(page.getByRole('alert')).toContainText(reports.at(-1)!);
      await page.getByRole('button', { name: 'Dismiss' }).click();
      await expect(page.getByRole('alert')).toBeHidden();
      expect(errors).toEqual([]);
    });
  }

  test('that a newer version of the page has stored, and it stays', async ({ page }) => {
    const text = file([{ id: 'ema', key: 'a' }], 2);
    await save(page, text);
    const { errors } = await open(page);
    await expect.poll(() => rows(page)).toEqual(['Volume']);
    await add(page, 'RSI');
    await expect(page.getByRole('alert')).toContainText(
      'The settings in this browser are of a newer version of this page',
    );
    expect(await page.evaluate((key) => localStorage.getItem(key), KEY)).toBe(text);
    expect(errors).toEqual([]);
  });

  test('that the browser does not give out', async ({ page }) => {
    await page.addInitScript(() => {
      Object.defineProperty(window, 'localStorage', {
        get: () => {
          throw new Error('blocked');
        },
      });
    });
    const { reported, errors } = await open(page);
    await expect.poll(() => rows(page)).toEqual(['Volume']);
    await add(page, 'RSI');
    await expect.poll(() => rows(page)).toEqual(['Volume, RSI 14']);
    // Or nobody would know why it is gone after a reload.
    await expect(page.getByRole('alert')).toContainText('"onSave" threw: This browser did not store it: blocked');
    expect([reported.length, errors]).toEqual([1, []]);
  });
});
