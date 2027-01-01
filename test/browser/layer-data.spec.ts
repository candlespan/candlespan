// What a layer hears besides the bars: how long a change has waited, and where it begins.
import { expect, test, type Page } from '@playwright/test';
import { expectCandles, open } from './chart-setup.ts';

declare global {
  interface Window {
    waits: number[];
    /** When each of them came. */
    waitsAt: number[];
    /** How many bars, from which on they are others, and whether those before are the same objects. */
    changeStarts: [number, number, boolean][];
  }
}

/** A chart with a layer that keeps every `waited` in window.waits. */
async function mount(page: Page): Promise<void> {
  await open(page);
  await page.evaluate(() => {
    window.waits = [];
    window.waitsAt = [];
    const module = {
      name: 'waits',
      attach({ main }: { main: { addLayer(layer: object): void } }) {
        main.addLayer({
          update: ({ waited }: { waited: number }) =>
            void (window.waits.push(waited), window.waitsAt.push(performance.now())),
          draw() {},
        });
      },
    };
    window.chart = window.harness.mount({ chart: { modules: [module] } });
  });
  await expectCandles(page);
}

/** Three prices in 400 ms between `stop` and `go`, and one more after that. What the layer hears of both frames. */
const threePrices = (page: Page, how: 'no size' | 'no frames') =>
  page.evaluate(async (how) => {
    const { box, feed } = window.chart;
    const real = window.requestAnimationFrame;
    const frames = async (count: number) => {
      for (let i = 0; i < count; i++) {
        await new Promise((resolve) => real.call(window, resolve));
      }
    };
    const last = window.harness.generateBars(120, { step: 86_400_000 }).at(-1)!;
    const price = (close: number) =>
      feed.emit({ ...last, close, high: Math.max(last.high, close), low: Math.min(last.low, close) });
    price(last.close);
    await frames(3);
    window.waits = [];
    window.waitsAt = [];
    const held: FrameRequestCallback[] = [];
    if (how === 'no size') {
      box.style.display = 'none';
    } else {
      window.requestAnimationFrame = (run) => held.push(run);
    }
    await frames(3);
    for (let i = 1; i <= 3; i++) {
      price(last.close + i / 100);
      await new Promise((resolve) => setTimeout(resolve, i < 3 ? 100 : 200));
    }
    const during = window.waits.length;
    window.requestAnimationFrame = real;
    box.style.display = '';
    for (const run of held) {
      real.call(window, run);
    }
    while (!window.waits.length) {
      await frames(1);
    }
    price(last.close + 0.05);
    while (window.waits.length < 2) {
      await frames(1);
    }
    return { during, waits: window.waits, between: window.waitsAt[1]! - window.waitsAt[0]! };
  }, how);

for (const how of ['no size', 'no frames'] as const) {
  test(`${how} for 400 ms, as in a hidden page: the first frame says so, the next one does not`, async ({ page }) => {
    await mount(page);
    const { during, waits, between } = await threePrices(page, how);
    expect(during).toBe(0);
    expect(waits[0]).toBeGreaterThanOrEqual(395);
    // Without the 400 ms again: no more than the time since the first one, however long that takes on a busy machine.
    expect(waits[1]).toBeLessThanOrEqual(between + 50);
  });
}

test('it hears from which bar on something has changed, and all before that are the same objects', async ({ page }) => {
  await open(page);
  await page.evaluate(() => {
    window.changeStarts = [];
    let before: readonly object[] = [];
    const module = {
      name: 'told',
      attach({ main }: { main: { addLayer(layer: object): void } }) {
        main.addLayer({
          update({ bars, changedFrom }: { bars: readonly object[]; changedFrom: number }) {
            window.changeStarts.push([
              bars.length,
              changedFrom,
              bars.slice(0, changedFrom).every((bar, i) => bar === before[i]),
            ]);
            before = bars;
          },
          draw() {},
        });
      },
    };
    window.chart = window.harness.mount({ chart: { modules: [module] } });
  });
  await expectCandles(page);
  const after = async (act: () => void) => {
    await page.evaluate(() => void (window.changeStarts = []));
    await page.evaluate(act);
    await expect.poll(() => page.evaluate(() => window.changeStarts.length)).toBeGreaterThan(0);
    return page.evaluate(() => window.changeStarts);
  };
  const [[count]] = (await page.evaluate(() => window.changeStarts.slice(-1))) as [[number, number, boolean]];
  const last = () => {
    const bar = window.harness.generateBars(120, { step: 86_400_000 }).at(-1)!;
    window.chart.feed.emit({ ...bar, close: bar.low });
  };
  await after(last);
  expect(
    await after(() => {
      const bar = window.harness.generateBars(120, { step: 86_400_000 }).at(-1)!;
      window.chart.feed.emit({ ...bar, close: bar.high });
    }),
  ).toEqual([[count, count - 1, true]]);
  // Two changes in one frame: the earlier one counts.
  expect(
    await after(() => {
      const bar = window.harness.generateBars(120, { step: 86_400_000 }).at(-1)!;
      for (const days of [1, 2]) {
        window.chart.feed.emit({ ...bar, time: bar.time + days * 86_400_000 });
      }
    }),
  ).toEqual([[count + 2, count - 1, true]]);
  // Other objects, although the prices are the same.
  expect(
    (
      await after(() => {
        window.chart.feed.pages = [window.harness.generateBars(120, { step: 86_400_000 })];
        window.chart.chart.reload();
      })
    ).at(0),
  ).toEqual([120, 0, true]);
});

test('a layer that changes the symbol when the oldest bars would go: the bars of the other one all stay', async ({
  page,
}) => {
  await open(page);
  await page.evaluate(() => {
    window.waits = [];
    const pages = [1200, 50].map((count) => window.harness.generateBars(count, { step: 86_400_000 }));
    const module = {
      name: 'switches',
      attach({ main }: { main: { addLayer(layer: object): void } }) {
        main.addLayer({
          update: ({ bars }: { bars: readonly object[] }) => void (window.waits = [bars.length]),
          draw() {},
          needsBefore() {
            window.chart.chart.update({ symbol: 'OTHER' });
            return false;
          },
        });
      },
    };
    window.chart = window.harness.mount({ pages, chart: { view: { maxBars: 1000 }, modules: [module] } });
  });
  await expect
    .poll(() => page.evaluate(() => [window.chart.chart.state.symbol, window.waits[0]]))
    .toEqual(['OTHER', 50]);
  expect(await page.evaluate(() => window.chart.errors)).toEqual([]);
});
