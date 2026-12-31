// The tags of an axis that writes something else than prices: that, with the price below it.
import { expect, test, type Page } from '@playwright/test';
import type { FrameLayout } from '../../src/chart/frame-layout.ts';
import type { PriceRange } from '../../src/scale/price-axis.ts';
import { STALE_TEXT_CSS } from '../../src/render/theme.ts';
import { confirmLive, nextFrame, recordTexts } from './chart-setup.ts';
import { layout, move, ready } from './input-setup.ts';

interface Text {
  text: string;
  x: number;
  y: number;
}
type Picture = {
  layout: FrameLayout;
  rows: { covered: number };
  invalidate(): void;
  repaint(): void;
};
type Internals = { picture: Picture; viewState: { manualRange: PriceRange | null } };

const LAST = 102.86;
const above = (price: number) => `${(price - 100).toFixed(2)}%`;

/** Draws the chart, with this range of its prices, and writes how far each one is above 100. Returns the texts of the axis. */
async function relate(page: Page, range?: PriceRange, wide = ''): Promise<Text[]> {
  await page.evaluate((range) => {
    const { picture, viewState } = window.chart.chart as unknown as Internals;
    if (range) {
      viewState.manualRange = range;
    }
    picture.invalidate();
  }, range);
  // What the legend covers is known one frame later.
  for (let i = 0; i < 2; i++) {
    await nextFrame(page);
  }
  await page.evaluate((wide) => {
    const { picture } = window.chart.chart as unknown as Internals;
    const percent = (price: number) => `${(price - 100).toFixed(2)}%`;
    picture.layout.panes[0]!.relative = {
      tick: (price) => `${percent(price)} t`,
      tag: (price) => percent(price) + wide,
    };
    (window as unknown as { texts: Text[] }).texts.length = 0;
    picture.repaint();
  }, wide);
  await nextFrame(page);
  return axis(page);
}

/** What is written right of the plot, in the order in which it was drawn. The tags come last. */
async function axis(page: Page): Promise<Text[]> {
  const { width, height } = await layout(page);
  const texts = await page.evaluate(() => (window as unknown as { texts: Text[] }).texts.slice());
  return texts.filter(({ x, y }) => x > width && y < height);
}

/** The y of a price. */
async function placeOf(page: Page, price: number): Promise<number> {
  const { height, range } = (await layout(page)).panes[0]!;
  return ((range!.max - price) / (range!.max - range!.min)) * height;
}

const isTick = ({ text }: Text) => text.endsWith(' t');

test.beforeEach(({ page }) => recordTexts(page));

test('the last price: two lines, 14 px apart, at one x', async ({ page }) => {
  await ready(page);
  const { close } = await page.evaluate(() => window.harness.generateBars(120, { step: 86_400_000 }).at(-1)!);
  expect(close).toBe(LAST);
  const [upper, lower] = (await relate(page)).slice(-2);
  expect([upper!.text, lower!.text]).toEqual([above(LAST), LAST.toFixed(2)]);
  expect([lower!.x, lower!.y]).toEqual([upper!.x, upper!.y + 14]);
  expect((upper!.y + lower!.y) / 2).toBeCloseTo(await placeOf(page, LAST), 6);
});

test('the crosshair: both lines say the same price', async ({ page }) => {
  await ready(page);
  await relate(page);
  for (const y of [40, 101, 203, 322, 440]) {
    await page.evaluate(() => void ((window as unknown as { texts: Text[] }).texts.length = 0));
    await move(page, 300, y);
    await nextFrame(page);
    const [upper, lower] = (await axis(page)).slice(-2);
    expect(upper!.text).toBe(above(Number(lower!.text)));
    expect((upper!.y + lower!.y) / 2).toBe(y);
  }
});

test('ticks have the text of the axis, and none is closer than 22 px to the tag', async ({ page }) => {
  await ready(page);
  const { ticks, range } = (await layout(page)).panes[0]!;
  // Each time one tick a little farther from the last price.
  const tick = ticks.reduce((a, b) => (Math.abs(b - LAST) < Math.abs(a - LAST) ? b : a));
  const seen = { with: 0, without: 0 };
  for (const distance of [14, 18, 21.5, 22.5, 25]) {
    // The range that puts them so far apart, with the last price in its middle.
    const half = (Math.abs(tick - LAST) * 236) / distance;
    if (half > 4 * (range!.max - range!.min)) {
      continue;
    }
    const texts = await relate(page, { min: LAST - half, max: LAST + half });
    const [upper] = texts.slice(-2);
    const heights = texts.filter(isTick).map(({ y }) => Math.abs(y - upper!.y - 7));
    expect(Math.min(...heights)).toBeGreaterThanOrEqual(22);
    if (heights.some((height) => Math.abs(height - distance) < 0.01)) {
      seen.with++;
    } else {
      seen.without++;
    }
  }
  expect(seen).toEqual({ with: 2, without: 3 });
});

test('an order keeps its price, and loses its text under the taller tag', async ({ page }) => {
  await ready(page);
  await confirmLive(page);
  const { height, range } = (await layout(page)).panes[0]!;
  const below = (pixels: number) => LAST - (pixels / height) * (range!.max - range!.min);
  for (const [pixels, isRead] of [
    [20, false],
    [23, true],
  ] as const) {
    await page.evaluate(
      (value) => window.chart.chart.update({ modules: [window.harness.marked(value, { text: 'order' })] }),
      below(pixels),
    );
    const texts = await relate(page, range!);
    expect(texts.some(({ text }) => text === 'order')).toBe(isRead);
    expect(texts.at(-1)!.text).toBe(LAST.toFixed(2));
  }
});

test('at both edges the tag is whole', async ({ page }) => {
  await ready(page);
  const { height } = await layout(page);
  for (const [range, y] of [
    [{ min: 80, max: 90 }, 9],
    [{ min: 110, max: 120 }, height - 23],
  ] as const) {
    const [upper, lower] = (await relate(page, range)).slice(-2);
    expect([upper, lower].map((each) => [each!.text, each!.y])).toEqual([
      [above(LAST), y],
      [LAST.toFixed(2), y + 14],
    ]);
  }
});

test('the legend covers the upper line: no tag at all', async ({ page }) => {
  await ready(page);
  // In a chart this narrow what a module says lies over the axis.
  await page.evaluate(() => {
    Object.assign(window.chart.box.style, { width: '100px', height: '300px' });
    window.chart.chart.update({ modules: [window.harness.marked(100, { color: 'nope' })] });
  });
  await relate(page);
  const covered = await page.evaluate(() => (window.chart.chart as unknown as Internals).picture.rows.covered);
  expect(covered).toBeGreaterThan(20);
  const { height } = (await layout(page)).panes[0]!;
  /** The last price so far below what is covered. */
  const tagAt = async (pixels: number) => {
    const share = (covered + pixels) / height;
    return (await relate(page, { min: LAST - 10 * (1 - share), max: LAST + 10 * share }))
      .filter((each) => !isTick(each))
      .map(({ text }) => text);
  };
  expect(await tagAt(12)).toEqual([]);
  expect(await tagAt(14)).toEqual([above(LAST), LAST.toFixed(2)]);
});

test('a main pane 30 px high: one line, the price', async ({ page }) => {
  await ready(page, { chart: { timeAxis: false } });
  for (const [height, texts] of [
    [30, [LAST.toFixed(2)]],
    [32, [above(LAST), LAST.toFixed(2)]],
  ] as const) {
    await page.evaluate((height) => void (window.chart.box.style.height = `${height}px`), height);
    await nextFrame(page);
    expect((await relate(page)).filter((each) => !isTick(each)).map(({ text }) => text)).toEqual(texts);
  }
});

test('not live: both lines have the gray text', async ({ page }) => {
  await page.addInitScript(() => {
    const colors: unknown[] = [];
    Object.assign(window, { colors });
    const original = CanvasRenderingContext2D.prototype.fillText;
    CanvasRenderingContext2D.prototype.fillText = function (text, x, y) {
      colors.push(this.fillStyle);
      original.call(this, text, x, y);
    };
  });
  await ready(page);
  const colors = async () => {
    await relate(page);
    return page.evaluate(() => (window as unknown as { colors: string[] }).colors.slice(-2));
  };
  const [gray] = await page.evaluate((color) => {
    const context = document.createElement('canvas').getContext('2d')!;
    context.fillStyle = color;
    return [context.fillStyle];
  }, STALE_TEXT_CSS);
  expect(await colors()).not.toContain(gray);
  await page.evaluate(() => window.chart.feed.disconnect());
  await nextFrame(page);
  expect(await colors()).toEqual([gray, gray]);
});

test('an axis that is too narrow: the tag reaches into the plot with both lines whole', async ({ page }) => {
  await ready(page, { chart: { priceAxis: { minWidth: 0 } } });
  await relate(page, undefined, ' and much more');
  const { width } = await layout(page);
  const [upper, lower] = await page.evaluate(() =>
    (window as unknown as { texts: Text[] }).texts.filter(({ y }) => y < 470).slice(-2),
  );
  expect([upper!.text, lower!.text]).toEqual([`${above(LAST)} and much more`, LAST.toFixed(2)]);
  expect(upper!.x).toBe(lower!.x);
  expect(upper!.x).toBeLessThan(width);
  const right = await page.evaluate(
    ([text, x]) => {
      const context = window.chart.canvas('overlay').getContext('2d')!;
      return Number(x) + context.measureText(String(text)).width;
    },
    [upper!.text, upper!.x] as const,
  );
  expect(right).toBeLessThanOrEqual(800 - 5);
});

test('without it the picture is the one before', async ({ page }) => {
  await ready(page);
  await move(page, 300, 200);
  await nextFrame(page);
  const overlay = () => page.evaluate(() => window.chart.canvas('overlay').toDataURL());
  const before = await overlay();
  await relate(page);
  expect((await overlay()) === before).toBe(false);
  await page.evaluate(() => (window.chart.chart as unknown as Internals).picture.invalidate());
  await nextFrame(page);
  expect((await overlay()) === before).toBe(true);
});
