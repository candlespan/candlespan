// The example examples/gallery/built-intervals: what the chart shows of an interval that the server does not have.
import { expect, test, type Page } from '@playwright/test';
import type { Bar, Interval } from '../../src/types.ts';

const [MINUTE, HOUR, DAY] = [60_000, 3_600_000, 86_400_000];
const FILE = '/examples/gallery/built-intervals/exchange.ts';
const STEPS = { '5m': 5 * MINUTE, '15m': 15 * MINUTE, '1h': HOUR, '4h': 4 * HOUR };
// The exchange is 3 hours ahead at this time, so it is 13:04:45 there, and a bar of 5 minutes ends soon.
const NOW = Date.UTC(2026, 11, 28, 10, 4, 45);
const OPENS = 9.5 * HOUR - 3 * HOUR;

const legend = (page: Page) => page.locator('[data-part=legend]');
const errors: string[] = [];

/** The clock stands still from then on, so the exchange does too. */
async function open(page: Page): Promise<void> {
  errors.length = 0;
  page.on('pageerror', (error) => void errors.push(String(error)));
  // The warnings of the chart itself too: it says when it cannot build an interval.
  page.on(
    'console',
    (message) => (message.type() === 'error' || message.text().includes('candlespan:')) && errors.push(message.text()),
  );
  // Four minutes for a slow computer to load the page.
  await page.clock.install({ time: NOW - 4 * MINUTE });
  await page.goto('/examples/gallery/built-intervals/');
  await expect(legend(page)).toContainText('Close', { timeout: 15_000 });
  await page.clock.pauseAt(NOW);
}
/** Lets a frame pass, in which nobody trades. */
const frame = (page: Page) => page.clock.runFor(40);
/** The exchange has one trade each half a second. Leaps, because a frame for each 16 ms takes long without a graphics card. */
async function trades(page: Page, count: number): Promise<void> {
  for (let i = 0; i < count; i++) await page.clock.fastForward(500);
  await frame(page);
}

/** The newest bars that the server has, from the module that runs in the page. */
const served = (page: Page, interval: Interval, limit: number): Promise<readonly Bar[]> =>
  page.evaluate(
    async ({ file, interval, limit }) => {
      const { exchange } = (await import(file)) as typeof import('../../examples/gallery/built-intervals/exchange.ts');
      const { signal } = new AbortController();
      return exchange.getBars({ symbol: await exchange.resolveSymbol('ACME', signal), interval, limit }, signal);
    },
    { file: FILE, interval, limit },
  );

/** The plainest way: what begins the same goes together. */
function together(bars: readonly Bar[], startOf: (time: number) => number): Bar[] {
  const groups = new Map<number, Bar[]>();
  for (const bar of bars) groups.set(startOf(bar.time), [...(groups.get(startOf(bar.time)) ?? []), bar]);
  return [...groups].map(([time, all]) => ({
    ...{
      time,
      open: all[0]!.open,
      close: all.at(-1)!.close,
      volume: all.reduce((sum, { volume }) => sum + volume!, 0),
    },
    ...{ high: Math.max(...all.map(({ high }) => high)), low: Math.min(...all.map(({ low }) => low)) },
  }));
}
/** The last `count` bars. Of the oldest one that is served a part can be missing, so there are more. */
async function expected(page: Page, interval: keyof typeof STEPS | '1W', count = 1): Promise<Bar[]> {
  // The first day of 1970 was a Thursday.
  if (interval === '1W')
    return together(await served(page, '1D', (count + 1) * 7), (time) => time - ((time / DAY + 3) % 7) * DAY).slice(
      -count,
    );
  return together(await served(page, '1m', ((count + 1) * STEPS[interval]) / MINUTE), (time) => {
    const opened = Math.floor((time + 3 * HOUR) / DAY) * DAY + OPENS;
    return opened + Math.floor((time - opened) / STEPS[interval]) * STEPS[interval];
  }).slice(-count);
}
const inLegend = ({ open, high, low, close }: Bar) =>
  new RegExp(
    ['Open', open, 'High', high, 'Low', low, 'Close', close]
      .map((each) => (typeof each === 'number' ? each.toFixed(2).replace('.', '\\.') : each))
      .join('\\s*'),
  );

/** Goes back with the crosshair from the last bar on. */
async function compare(page: Page, interval: keyof typeof STEPS | '1W', count: number): Promise<void> {
  const bars = (await expected(page, interval, count)).reverse();
  expect(bars).toHaveLength(count);
  await page.locator('[aria-roledescription=chart]').focus();
  for (const [i, bar] of bars.entries()) {
    await page.keyboard.press('Shift+ArrowLeft');
    await frame(page);
    await expect(legend(page), `${interval}, ${i} bars before the last one`).toContainText(inLegend(bar));
  }
  await page.keyboard.press('Escape');
  await frame(page);
}
async function pick(page: Page, interval: Interval, words: string): Promise<void> {
  await page.getByRole('button', { name: /^Interval, / }).click();
  await page.getByRole('menuitemradio', { name: interval, exact: true }).click();
  await expect(page.getByRole('button', { name: `Interval, ${words}` })).toBeVisible();
  await expect(async () => {
    await frame(page);
    await expect(page.getByRole('group', { name: new RegExp(`^ACME, ${interval}, \\d`) })).toBeVisible({
      timeout: 200,
    });
  }).toPass();
}

test.afterEach(() => expect(errors).toEqual([]));

test('every built interval has the bars that a plain count over those of the server gives, over days and weeks', async ({
  page,
}) => {
  test.setTimeout(120_000);
  await open(page);
  // The day has 43 of these until now, so this is yesterday too.
  await compare(page, '5m', 50);
  await pick(page, '15m', '15 minutes');
  await compare(page, '15m', 45);
  await pick(page, '1h', '1 hour');
  await compare(page, '1h', 20);
  // Of 6 and a half hours the second one has only the rest.
  await pick(page, '4h', '4 hours');
  await compare(page, '4h', 12);
  await pick(page, '1W', '1 week');
  await compare(page, '1W', 12);
});

test('live: the last bar grows with each trade, and a new one begins at its time', async ({ page }) => {
  await open(page);
  const last = async () => (await expected(page, '5m'))[0]!;
  const before = await last();
  await trades(page, 10);
  const grown = await last();
  expect(grown.time).toBe(before.time);
  expect(grown.volume).toBeGreaterThan(before.volume!);
  await expect(legend(page)).toContainText(inLegend(grown));

  await trades(page, 30);
  expect((await last()).time).toBe(before.time + 5 * MINUTE);
  await compare(page, '5m', 3);
});

test('the market closes: the last bar stays, and the next one is of the next day', async ({ page }) => {
  await open(page);
  await pick(page, '4h', '4 hours');
  const last = async () => (await expected(page, '4h'))[0]!;
  // Until 15:59:55, and over the close.
  await page.clock.pauseAt(Date.UTC(2026, 11, 28, 12, 59, 55));
  await trades(page, 14);
  const closed = await last();
  expect(closed.time).toBe(Date.UTC(2026, 11, 28, 10, 30));
  await trades(page, 6);
  expect(await last()).toEqual(closed);
  await compare(page, '4h', 3);

  await page.clock.pauseAt(Date.UTC(2026, 11, 29, 6, 31));
  await trades(page, 6);
  expect((await last()).time).toBe(Date.UTC(2026, 11, 29, 6, 30));
  await compare(page, '4h', 3);
});
