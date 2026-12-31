// Averages in the shape of candles: what the legend says of them, and that none is drawn that would still change.
import { expect, test, type Page } from '@playwright/test';
import type { ChartTypeApi } from '../../src/chart-types.ts';
import type { Bar } from '../../src/types.ts';
import { generateBars } from '../helpers/bars.ts';
import { control, nextFrame, open } from './chart-setup.ts';
import { shownType } from './chart-types-setup.ts';
import { layout } from './input-setup.ts';
import { rows } from './modules-setup.ts';
import type { MountOptions } from './page.ts';

declare global {
  interface Window {
    older: ((bars: Bar[]) => void)[]; // answers a page of older bars that a chart waits for
  }
}

const DAY = 86_400_000;
const LOADING = 'Loading older prices';
/** How many bars are loaded at first, and how many come with the older page. */
const LENGTH = 300;

interface Setup extends MountOptions {
  initial?: 'candles' | 'heikin-ashi' | 'hollow-candles';
  polish?: boolean;
}

/** A chart in window.chart with candles and Heikin-Ashi, and with nothing else that has the color of a candle. */
async function mountAverages(
  page: Page,
  { initial = 'heikin-ashi', polish = false, ...options }: Setup = {},
): Promise<void> {
  await open(page);
  await page.evaluate(
    ({ initial, polish, options }) => {
      const { chartTypes, language, mount, pl } = window.harness;
      const { candles, chartType, heikinAshi, hollowCandles } = chartTypes;
      const types = chartType({ available: [candles, heikinAshi, hollowCandles], initial, controls: false });
      window.chart = mount({
        ...options,
        chart: { lastPrice: false, modules: [types, ...(polish ? [language(pl)] : [])], ...options.chart },
      });
      window.typesApi = (window.chart.chart.modules as unknown as { chartType: ChartTypeApi }).chartType;
    },
    { initial, polish, options },
  );
  await expect.poll(() => page.evaluate(() => window.chart.chart.state.status)).toBe('ready');
  await nextFrame(page);
}

/** Shows the loaded bars from number 20 on. The next pages come when the test sends them, after one that `fails`. */
async function scrollBack(page: Page, { fails = false, ...setup }: Setup & { fails?: boolean } = {}): Promise<void> {
  await mountAverages(page, { bars: LENGTH, ...setup });
  expect(await asked(page)).toBe(0);
  await page.evaluate((fails) => {
    window.older = [];
    const page = () => new Promise<Bar[]>((resolve) => window.older.push(resolve));
    window.chart.feed.pages = [...(fails ? [new Error('503')] : []), page(), page()];
  }, fails);
  const { from } = (await visible(page))!;
  await control(page, 'panBy', (from - 20) * 8, 0);
  expect((await visible(page))!.from).toBe(20);
}

/** Bars that end at the time and the price at which the loaded ones begin. */
function sendOlder(page: Page): Promise<void> {
  const [first] = generateBars(1, { step: DAY });
  const bars = generateBars(LENGTH, { step: DAY, start: first!.time - LENGTH * DAY, seed: 2 });
  const moved = (price: number) => Math.round((price + first!.open - bars.at(-1)!.close) * 100) / 100;
  const older = bars.map(({ time, open, high, low, close }) => ({
    time,
    open: moved(open),
    high: moved(high),
    low: moved(low),
    close: moved(close),
  }));
  return page.evaluate((bars) => window.older.shift()!(bars), older);
}

/** How often the chart has asked for older bars. */
const asked = (page: Page) =>
  page.evaluate(() => window.chart.feed.calls.filter((call) => call.startsWith('bars before')).length);

const visible = (page: Page) =>
  page.evaluate(() => {
    const { picture } = window.chart.chart as unknown as {
      picture: { layout: { visible: { from: number; to: number } | null } };
    };
    return picture.layout.visible;
  });

/** The pixels of candles of the first 64 loaded bars and what is left of them, those of all other bars, and the picture of these. */
const parts = (page: Page) =>
  page.evaluate((length) => {
    const { chart, canvas } = window.chart;
    const { picture } = chart as unknown as {
      picture: { layout: { view: Parameters<typeof window.harness.xOfIndex>[0]; width: number } };
    };
    const { view, width } = picture.layout;
    const base = canvas('base');
    // Counted from the newest bar, because older ones move every index.
    const edge = Math.floor((window.harness.xOfIndex(view, width, length, 64) - view.barWidth / 2) * devicePixelRatio);
    const cut = (from: number, to: number) => {
      const part = document.createElement('canvas');
      Object.assign(part, { width: to - from, height: base.height });
      part.getContext('2d')!.drawImage(base, -from, 0);
      return part;
    };
    const candles = (part: HTMLCanvasElement) =>
      window.harness.count(part, '#00ff00') + window.harness.count(part, '#ff0000');
    const [left, right] = [cut(0, edge), cut(edge, base.width)];
    return { left: candles(left), right: candles(right), picture: right.toDataURL() };
  }, LENGTH);

test('the legend writes Heikin-Ashi and the real O, H, L, C, and the name goes with the type', async ({ page }) => {
  await mountAverages(page, { initial: 'candles' });
  const legend = () => page.locator('[data-part=legend]').textContent();
  const real = await legend();
  const last = generateBars(120, { step: DAY }).at(-1)!;
  for (const price of [last.open, last.high, last.low, last.close]) {
    expect(real).toContain(price.toFixed(2));
  }
  expect(await rows(page)).toEqual([]);
  await page.evaluate(() => window.typesApi.use('heikin-ashi'));
  await nextFrame(page);
  expect([await shownType(page), await rows(page), await legend()]).toEqual(['heikin-ashi', ['Heikin-Ashi'], real]);
  await page.evaluate(() => window.chart.chart.update({ legend: false }));
  await nextFrame(page);
  expect(await rows(page)).toEqual(['Heikin-Ashi']);
  await page.evaluate(() => window.typesApi.use('candles'));
  await nextFrame(page);
  expect(await rows(page)).toEqual([]);
});

test('the name is spoken once, not at every price', async ({ page }) => {
  await mountAverages(page, { initial: 'candles' });
  await page.evaluate(() => {
    const spoken: string[] = [];
    Object.assign(window, { spoken });
    for (const region of window.chart.box.querySelectorAll('[role=status], [aria-live]')) {
      const hear = () => region.textContent && spoken.push(region.textContent);
      new MutationObserver(hear).observe(region, { childList: true, characterData: true, subtree: true });
    }
    window.typesApi.use('heikin-ashi');
  });
  await nextFrame(page);
  const last = generateBars(120, { step: DAY }).at(-1)!;
  for (let i = 1; i <= 20; i++) {
    await page.evaluate((bar) => window.chart.feed.emit(bar), { ...last, high: 200, close: last.close + i / 100 });
    await nextFrame(page);
  }
  await expect(page.locator('[data-part=legend]')).toContainText((last.close + 0.2).toFixed(2));
  expect(await page.evaluate(() => (window as unknown as { spoken: string[] }).spoken)).toEqual(['Heikin-Ashi']);
});

test('no candle is cut', async ({ page }) => {
  // At bar 200 the price goes from 100 to 200, and the averages follow in a few bars.
  const JUMP = 200;
  const raised = ({ time, open, high, low, close }: Bar): Bar => ({
    time,
    open: open + 100,
    high: high + 100,
    low: low + 100,
    close: close + 100,
  });
  const bars = generateBars(300, { step: DAY }).map((bar, i) => (i < JUMP ? bar : raised(bar)));
  await mountAverages(page, { pages: [bars] });
  const { from } = (await visible(page))!;
  await control(page, 'panBy', (from - JUMP) * 8, 0);
  const { from: first, to } = (await visible(page))!;
  expect(first).toBe(JUMP);
  const lowest = Math.min(...bars.slice(first, to + 1).map(({ low }) => low));
  const { height, range } = (await layout(page)).panes[0]!;
  // Half of the pane is below every price of these bars.
  expect(range!.min).toBeLessThan(lowest - 50);
  const inRow = (row: number) =>
    page.evaluate((row) => {
      const width = 744 * devicePixelRatio;
      const { data } = window.chart
        .canvas('base')
        .getContext('2d')!
        .getImageData(0, row * devicePixelRatio, width, 1);
      return Array.from(
        { length: width },
        (_, i) => data[4 * i + 2] === 0 && (data[4 * i] === 255 || data[4 * i + 1] === 255),
      ).filter(Boolean).length;
    }, row);
  // The body of the first one begins at the price before the jump.
  expect(await inRow(Math.round(height * 0.7))).toBeGreaterThan(0);
  expect(await inRow(height - 1)).toBe(0);
});

test('scroll back while the older page is on its way: a gap with its reason, then the candles, and nothing else has moved', async ({
  page,
}) => {
  await scrollBack(page);
  expect([await rows(page), await asked(page)]).toEqual([['Heikin-Ashi', LOADING], 1]);
  const [before, axis] = [await parts(page), (await layout(page)).panes[0]!.range];
  expect(before.left).toBe(0);
  expect(before.right).toBeGreaterThan(500);
  await sendOlder(page);
  await expect.poll(() => rows(page)).toEqual(['Heikin-Ashi']);
  const after = await parts(page);
  expect(after.left).toBeGreaterThan(500);
  expect((await layout(page)).panes[0]!.range).toEqual(axis);
  expect(after.picture === before.picture).toBe(true);
});

test('the older page fails: the row stays, and goes when the next try brings it', async ({ page }) => {
  await scrollBack(page, { fails: true });
  await expect.poll(() => asked(page)).toBe(2);
  await nextFrame(page);
  expect(await rows(page)).toEqual(['Heikin-Ashi', LOADING]);
  expect((await parts(page)).left).toBe(0);
  await sendOlder(page);
  await expect.poll(() => rows(page)).toEqual(['Heikin-Ashi']);
  expect((await parts(page)).left).toBeGreaterThan(500);
});

test('another symbol while the page is on its way: no row and no candle of the old one', async ({ page }) => {
  await scrollBack(page);
  expect(await rows(page)).toEqual(['Heikin-Ashi', LOADING]);
  // The second page is that of the new symbol now.
  await page.evaluate(() => window.chart.chart.update({ symbol: 'MSFT' }));
  const candles = async () => {
    await nextFrame(page);
    return page.evaluate(() =>
      ['#00ff00', '#ff0000'].map((color) => window.harness.count(window.chart.canvas('base'), color)),
    );
  };
  expect([await candles(), await rows(page)]).toEqual([[0, 0], []]);
  await sendOlder(page);
  expect([await candles(), await rows(page)]).toEqual([[0, 0], []]);
  await page.evaluate((bars) => window.older.shift()!(bars), generateBars(LENGTH, { step: DAY, seed: 3 }));
  await expect.poll(() => rows(page)).toEqual(['Heikin-Ashi']);
  expect((await candles()).every((count) => count > 100)).toBe(true);
});

test('hollow candles while the older page fails: the first bar is missing, and a row says so until it is there', async ({
  page,
}) => {
  await scrollBack(page, { initial: 'hollow-candles', fails: true });
  expect(await rows(page)).toEqual([]);
  await control(page, 'panBy', 20 * 8, 0);
  expect((await visible(page))!.from).toBe(0);
  await expect.poll(() => asked(page)).toBe(2);
  await nextFrame(page);
  expect(await rows(page)).toEqual([LOADING]);
  await sendOlder(page);
  await expect.poll(() => rows(page)).toEqual([]);
});

test('Heikin-Ashi and Polish', async ({ page }) => {
  await scrollBack(page, { polish: true });
  expect(await rows(page)).toEqual(['Heikin-Ashi', 'Ładowanie starszych cen']);
});
