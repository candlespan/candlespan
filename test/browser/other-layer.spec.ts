// A layer in the prices of another symbol: the chart puts it where its percentage stands.
import { expect, test, type Page } from '@playwright/test';
import type { Drawn } from '../../src/chart/pane-frame.ts';
import type { ChartOptions } from '../../src/types.ts';
import type { ManyFeed, otherLine } from '../helpers/others.ts';
import { control, expectCandles, nextFrame, noWebGl, open, recordTexts } from './chart-setup.ts';
import { heightOf } from './hits-setup.ts';
import { at, move } from './input-setup.ts';

declare global {
  interface Window {
    feed: ManyFeed;
    spx: ReturnType<typeof otherLine>;
  }
}

const ACME = [100, 104, 108, 110, 115, 121];
const SPX = [50, 51, 52, 55, 52, 53];

interface Setup {
  acme?: readonly number[];
  spx?: readonly number[];
  line?: Parameters<typeof otherLine>[1];
  chart?: Partial<ChartOptions<never>>;
  later?: boolean; // the line comes with `addLine`
}

/** Days of ACME in window.chart, and SPX as a line in window.spx. No day lies outside of the view. */
async function mount(
  page: Page,
  { acme = ACME, spx = SPX, line = {}, chart = {}, later = false }: Setup = {},
): Promise<void> {
  await open(page);
  await page.evaluate(
    ({ acme, spx, line, chart, later }) => {
      const { harness } = window;
      window.feed = new harness.ManyFeed();
      window.feed.has('ACME', '1D', acme);
      window.feed.has('SPX', '1D', spx);
      window.spx = harness.otherLine('SPX', line);
      window.chart = harness.mount({
        chart: { ...chart, symbol: 'ACME', interval: '1D', datafeed: window.feed, modules: later ? [] : [window.spx] },
      });
    },
    { acme, spx, line, chart, later },
  );
  await expectCandles(page);
  if (!later) await drawn(page);
}

const drawn = async (page: Page) => {
  await expect.poll(() => page.evaluate(() => window.spx.seen.draws)).toBeGreaterThan(0);
  await nextFrame(page);
};

/** Heights in the main pane: of a price of SPX in its frame, and of one of ACME. */
const spxAt = (page: Page, price: number) => page.evaluate((price) => window.spx.seen.frame!.y(price), price);
const acmeAt = (page: Page, price: number) => heightOf(page, price);

const labels = (page: Page) => page.evaluate(() => window.chart.chart.state.priceLabels);
const errors = (page: Page) =>
  page.evaluate(() => window.chart.errors.map(({ code, message }) => `${code}: ${message}`));

test('SPX at 55 stands where ACME at 110 does', async ({ page }) => {
  await mount(page);
  const y = await acmeAt(page, 110);
  expect(await spxAt(page, 55)).toBeCloseTo(y, 6);
  const pixel = await page.evaluate((y) => {
    const { drawn } = (window.chart.chart as unknown as { picture: { drawn: Drawn } }).picture;
    const dpr = devicePixelRatio;
    return window.harness.pixel(
      window.chart.canvas('base'),
      Math.round(drawn.frames[0]!.x(3) * dpr),
      Math.round(y * dpr),
    );
  }, y);
  expect(pixel.slice(0, 3)).toEqual([255, 0, 255]);
  expect([await labels(page), await errors(page)]).toEqual(['percent', []]);
});

test('a label of the layer stands at its price', async ({ page }) => {
  await recordTexts(page);
  await mount(page, { line: { label: true }, chart: { lastPrice: false } });
  const text = await page.evaluate(() =>
    (window as unknown as { texts: { text: string; y: number }[] }).texts.filter(({ text }) => text === '53.00').at(-1),
  );
  expect(Math.abs(text!.y - (await acmeAt(page, 106)))).toBeLessThan(6);
});

test('a price of SPX: its line moves, and no other module is told', async ({ page }) => {
  await mount(page);
  const told = await page.evaluate(async () => {
    const { chart, feed, harness, spx } = window;
    const study = harness.study();
    chart.chart.update({ modules: [spx, study] });
    for (let i = 0; i < 3; i++) await new Promise(requestAnimationFrame);
    const before = study.seen.updates.length;
    feed.price('SPX', '1D', 54);
    for (let i = 0; i < 2; i++) await new Promise(requestAnimationFrame);
    return { study: study.seen.updates.length - before, last: spx.seen.last };
  });
  expect(told).toEqual({ study: 0, last: 54 });
});

test('its older pages move nothing until they reach the view', async ({ page }) => {
  await open(page);
  const heights = await page.evaluate(async () => {
    const { harness } = window;
    const feed = new harness.ManyFeed();
    feed.pages.SPX = 30;
    const spx = harness.otherLine('SPX');
    const { chart } = harness.mount({ chart: { symbol: 'ACME', interval: '1D', datafeed: feed, modules: [spx] } });
    const { picture } = chart as unknown as { picture: { drawn: Drawn | null } };
    const heights: number[] = [];
    while (!spx.seen.draws || !picture.drawn) {
      const frame = picture.drawn?.frames[0];
      const y = frame && Math.round(frame.y(frame.bars.at(-1)!.close));
      if (y !== undefined && heights.at(-1) !== y) heights.push(y);
      await new Promise(requestAnimationFrame);
    }
    const { from, bars } = spx.seen.frame!;
    return {
      heights,
      reaches: spx.seen.loaded!.bars[0]!.time <= bars[from]!.time,
      pages: feed.log.filter((call) => call.startsWith('SPX: bars')).length,
    };
  });
  expect(heights.heights).toHaveLength(1);
  expect(heights.reaches).toBe(true);
  expect(heights.pages).toBeGreaterThan(2);
});

test('priceLabels before the first frame: percent with SPX in the main pane, price with SPX in its own', async ({
  page,
}) => {
  await open(page);
  const told = await page.evaluate(async () => {
    const { harness } = window;
    const all: string[][] = [];
    for (const own of [false, true]) {
      const told: string[] = [];
      const feed = new harness.ManyFeed();
      const spx = harness.otherLine('SPX', { own });
      const { chart } = harness.mount({
        chart: {
          symbol: 'ACME',
          interval: '1D',
          datafeed: feed,
          modules: [spx],
          onChange: ({ priceLabels }) => told.push(priceLabels),
        },
      });
      told.push(chart.state.priceLabels);
      while (!spx.seen.draws || !spx.seen.loaded!.live) await new Promise(requestAnimationFrame);
      all.push([...new Set([...told, chart.state.priceLabels])]);
    }
    return all;
  });
  expect(told).toEqual([['percent'], ['price']]);
});

/** The range by hand of the main pane, null without one. */
const byHand = (page: Page) =>
  page.evaluate(
    () =>
      (window.chart.chart as unknown as { viewState: { manualRange: { min: number } | null } }).viewState.manualRange,
  );

const addLine = (page: Page) => page.evaluate(() => window.chart.chart.update({ modules: [window.spx] }));

test('scaled by hand, then SPX is added: the prices fit again', async ({ page }) => {
  await mount(page, { later: true });
  await control(page, 'scalePrice', 3);
  expect(await byHand(page)).not.toBeNull();
  await addLine(page);
  await drawn(page);
  expect(await byHand(page)).toBeNull();
  // From here on it is the choice of the trader again.
  await control(page, 'scalePrice', 3);
  await page.evaluate(() => window.feed.price('SPX', '1D', 54));
  await nextFrame(page);
  expect(await byHand(page)).not.toBeNull();
});

test('a line is dragged while SPX moves: the price under the pointer stays, and so does SPX', async ({ page }) => {
  await mount(page);
  await page.evaluate(() => {
    window.line = window.harness.grabLine(110);
    window.chart.chart.update({ modules: [window.spx, window.line] });
  });
  await nextFrame(page);
  const y = Math.round(await acmeAt(page, 110));
  await page.mouse.move(...(await at(page, 300, y)));
  await page.mouse.down();
  await move(page, 300, y + 30, 3);
  const read = async () => [await acmeAt(page, 110), await spxAt(page, 55)];
  const before = await read();
  // It would widen the range, and move the base.
  await page.evaluate(() => {
    for (const price of [90, 45, 100]) window.feed.price('SPX', '1D', price);
  });
  await nextFrame(page);
  expect(await read()).toEqual(before);
  await page.mouse.up();
  await nextFrame(page);
  expect(await read()).not.toEqual(before);
  expect((await page.evaluate(() => window.line.seen.calls)).at(-1)).toMatch(/^release/);
});

test('the bar of ACME ends, and no price of anybody comes: the line goes back by itself', async ({ page }) => {
  await page.clock.install({ time: Date.UTC(2026, 4, 31, 23, 59) });
  await page.goto('/test/browser/page.html');
  await page.waitForFunction(() => window.harness);
  await page.evaluate(() => {
    const { harness } = window;
    const feed = new harness.ManyFeed();
    const end = Date.UTC(2026, 5, 1);
    const bars = (offset: number, closes: number[]) =>
      closes.map((close, i) => ({
        time: end + offset - (closes.length - i) * 60_000,
        open: close,
        high: close,
        low: close,
        close,
      }));
    feed.has('ACME', '1m', bars(0, [100, 101, 102]));
    // Its bars begin half a minute later, so the newest one is not that of the last bar of ACME once this has ended.
    feed.has('SPX', '1m', bars(30_000, [50, 51, 55, 58]));
    window.spx = harness.otherLine('SPX');
    window.chart = harness.mount({ chart: { symbol: 'ACME', interval: '1m', datafeed: feed, modules: [window.spx] } });
  });
  // The browser tells the chart its size in real time, whatever the clock of the page says.
  await expect
    .poll(async () => {
      await page.clock.runFor(100);
      return page.evaluate(() => window.spx.seen.last);
    })
    .toBe(58);
  await page.clock.runFor(60_000);
  expect(await page.evaluate(() => window.spx.seen.last)).toBe(55);
});

test('a picked day before the view: SPX is asked for as far as that, also when prices are chosen. Without SPX no page is', async ({
  page,
}) => {
  await open(page);
  const before = await page.evaluate(async () => {
    const { harness } = window;
    const feed = (window.feed = new harness.ManyFeed());
    const since = new Date(Date.UTC(2026, 5, 1) - 700 * 86_400_000).toJSON().slice(0, 10);
    const scales = harness.percentScale();
    window.spx = harness.otherLine('SPX');
    window.chart = harness.mount({
      chart: { symbol: 'ACME', interval: '1D', datafeed: feed, modules: [scales, window.spx] },
    });
    scales.set({ labels: 'price', since });
    const day = Date.parse(since) - 86_400_000;
    while (!window.spx.seen.draws || !(window.spx.seen.loaded!.bars[0]!.time <= day))
      await new Promise(requestAnimationFrame);
    const closeOf = (symbol: string) => feed.barsOf(symbol, '1D').find(({ time }) => time === day)!.close;
    const main = (window.chart.chart as unknown as { picture: { drawn: Drawn } }).picture.drawn.frames[0]!;
    for (let i = 0; i < 3; i++) await new Promise(requestAnimationFrame);
    const heights = [window.spx.seen.frame!.y(closeOf('SPX')), main.y(closeOf('ACME'))];
    const { priceLabels } = window.chart.chart.state;
    // Without SPX.
    window.chart.chart.update({ modules: [scales] });
    feed.log.length = 0;
    for (let i = 0; i < 5; i++) await new Promise(requestAnimationFrame);
    return { heights, priceLabels, after: window.chart.chart.state.priceLabels, log: feed.log };
  });
  expect(before.heights[0]).toBeCloseTo(before.heights[1]!, 6);
  expect(before).toMatchObject({ priceLabels: 'percent', after: 'price', log: [] });
});

test('a price that throws takes only its module away', async ({ page }) => {
  await mount(page);
  await page.evaluate(() => {
    const broken = window.harness.otherLine('SPX', { name: 'broken', fails: true });
    window.chart.chart.update({ modules: [window.spx, broken] });
  });
  await expect.poll(() => errors(page)).toEqual(['module-failed: Module "broken" failed: no price']);
  await nextFrame(page);
  await expectCandles(page);
  expect(await spxAt(page, 55)).toBeCloseTo(await acmeAt(page, 110), 6);
});

test('a symbol of another module: the module does not come', async ({ page }) => {
  await mount(page);
  await page.evaluate(() => {
    const symbol = window.spx.seen.loaded!;
    window.chart.chart.update({
      modules: [
        window.spx,
        { name: 'thief', attach: ({ main }) => void main.addLayer({ draw() {}, other: { symbol, price: () => 1 } }) },
      ],
    });
  });
  await expect
    .poll(() => errors(page))
    .toEqual(['module-failed: Module "thief" failed: other.symbol has to come from loadSymbol']);
});

test('without WebGL2 the module stays, and nothing throws', async ({ page }) => {
  await noWebGl(page);
  await open(page);
  const codes = await page.evaluate(async () => {
    const { harness } = window;
    const { chart, errors } = harness.mount({
      chart: { datafeed: new harness.ManyFeed(), modules: [harness.otherLine('SPX')] },
    });
    await new Promise(requestAnimationFrame);
    chart.destroy();
    return errors.map(({ code }) => code);
  });
  expect(codes).toEqual(['webgl-unavailable']);
});
