// The times between the edges of the plot, by code. The views that a range gives are in test/unit/places.
import { expect, test, type Page } from '@playwright/test';
import type { AnyModule } from '../../src/module-types.ts';
import type { ViewApi, WantedTimes } from '../../src/view.ts';
import { expectCandles, nextFrame, open } from './chart-setup.ts';
import { drag } from './input-setup.ts';
import { errors } from './modules-setup.ts';
import { dayOf, mountView } from './view-setup.ts';

const now = async (page: Page) => {
  await nextFrame(page);
  const times = await page.evaluate(() => window.view.times.now);
  return times && [dayOf(times.from), dayOf(times.to), times.rightBars];
};
const set = (page: Page, times: WantedTimes) => page.evaluate((times) => window.view.times.set(times), times);

test('a range takes the whole plot, loads the older bars that it needs, and what is read shows the same again', async ({
  page,
}) => {
  await mountView(page);
  expect(await set(page, { from: '2025-03-01', to: '2025-05-31' })).toBe(true);
  expect(await now(page)).toEqual(['2025-03-01', '2025-05-31', 0]);
  const saved = (await page.evaluate(() => window.view.times.now))!;
  expect(await set(page, { from: '2026-09-01' })).toBe(true);
  expect(await now(page)).toEqual(['2026-09-01', '2026-09-26', 5]);
  expect(await set(page, saved)).toBe(true);
  expect(await now(page)).toEqual(['2025-03-01', '2025-05-31', 0]);
  expect(await set(page, { from: '2026-09-01', rightBars: 12 })).toBe(true);
  expect(await now(page)).toEqual(['2026-09-01', '2026-09-26', 12]);
});

test('out of reach: false, the chart says it, and it shows what there is', async ({ page }) => {
  await mountView(page);
  expect(await set(page, { from: '2020-01-01', to: '2024-03-31' })).toBe(false);
  await expect(page.getByText('No prices before Jan 1, 2024').first()).toBeVisible();
  expect(await now(page)).toEqual(['2024-01-01', '2024-03-31', 0]);
});

for (const [what, call] of [
  ['a symbol that cannot be resolved', 'resolveSymbol'],
  ['bars that fail', 'getBars'],
] as const) {
  test(`${what}: false, and the range is there once the datafeed answers`, async ({ page }) => {
    await mountView(page);
    const answer = await page.evaluate(async (call) => {
      const { chart, feed } = window.chart;
      const own = feed[call];
      Object.assign(feed, { [call]: () => Promise.reject(new Error('no server')) });
      chart.update({ symbol: 'OTHER' });
      const wanted = { from: '2026-01-01', to: '2026-01-31' };
      const waiting = await window.view.times.set(wanted);
      // Frames of a chart without bars.
      await new Promise(requestAnimationFrame);
      await new Promise(requestAnimationFrame);
      const answer = [waiting, await window.view.times.set(wanted), chart.state.status];
      Object.assign(feed, { [call]: own });
      return answer;
    }, call);
    expect(answer).toEqual([false, false, 'failed']);
    await expect.poll(() => now(page)).toEqual(['2026-01-01', '2026-01-31', 0]);
  });
}

test('a listener hears of a pan, a zoom, a new bar, and of another symbol before any of its bars', async ({ page }) => {
  await mountView(page);
  await set(page, { from: '2026-09-01' });
  await page.evaluate(() => void window.view.times.watch((times) => window.changes.push(times)));
  const heard = () =>
    page.evaluate(() => window.changes.splice(0) as ({ from: number; to: number; rightBars: number } | null)[]);
  expect((await heard()).map((times) => times && dayOf(times.to))).toEqual(['2026-09-26']);
  await drag(page, [200, 200], [460, 200]);
  await nextFrame(page);
  const panned = await heard();
  expect(panned.at(-1)!.from).toBeLessThan(Date.UTC(2026, 8, 1));
  expect(panned.length).toBeLessThan(40);
  await page.evaluate(() => window.view.times.set({ from: '2026-09-01' }));
  await heard();
  // Nothing moves.
  await page.mouse.move(300, 300);
  await nextFrame(page);
  expect(await heard()).toEqual([]);
  await page.evaluate(() =>
    window.chart.feed.emit({ time: Date.UTC(2026, 8, 27), open: 100, high: 101, low: 99, close: 100, volume: 1 }),
  );
  await nextFrame(page);
  expect(dayOf((await heard()).at(-1)!.to)).toBe('2026-09-27');
  await page.evaluate(() => void window.chart.chart.update({ symbol: 'OTHER' }));
  expect((await heard())[0]).toBeNull();
});

test('a module that leaves while the older bars load moves nothing any more', async ({ page }) => {
  await open(page);
  await page.evaluate(() => {
    const { harness } = window;
    const datafeed = new harness.ManyFeed();
    const older = new Promise((resolve) => Object.assign(window, { answer: resolve, log: datafeed.log }));
    datafeed.answers = (call) => (call.endsWith('older') ? older : undefined);
    window.chart = harness.mount({
      chart: { symbol: 'AAPL', interval: '1D', datafeed, modules: [harness.view() as AnyModule] },
    });
  });
  await expectCandles(page);
  const seen = await page.evaluate(async () => {
    const { chart } = window.chart;
    const { log, answer } = window as unknown as { log: string[]; answer(): void };
    const { view } = chart.modules as unknown as { view: ViewApi };
    const { now } = view.times;
    const frames = async () => {
      for (let i = 0; i < 5; i++) {
        await new Promise(requestAnimationFrame);
      }
    };
    // Two pages back.
    const isShown = view.times.set({ from: now!.from - 400 * 86_400_000 });
    await frames();
    chart.update({ modules: [] });
    answer();
    await frames();
    const again = window.harness.view();
    chart.update({ modules: [again as AnyModule] });
    await frames();
    const after = (chart.modules as unknown as { view: ViewApi }).view.times.now;
    return { isShown: await isShown, now, after, pages: log.filter((call) => call.endsWith('older')).length };
  });
  expect(seen).toMatchObject({ isShown: false, pages: 1 });
  expect(seen.after).toEqual(seen.now);
  expect(await errors(page)).toEqual([]);
});

test('a wrong range throws at once', async ({ page }) => {
  await mountView(page);
  const thrown = await page.evaluate(() =>
    [{ from: 'yesterday' }, { from: '2026-01-01', to: NaN }, { from: 1, rightBars: -1 }, { from: 1, until: 2 }, {}].map(
      (times) => {
        try {
          void window.view.times.set(times as never);
          return null;
        } catch (error) {
          return String(error);
        }
      },
    ),
  );
  expect(thrown).toEqual([
    'TypeError: view.times: "from" needs a day like "2026-03-12" or a time in milliseconds, got "yesterday"',
    'TypeError: view.times: "to" needs a day like "2026-03-12" or a time in milliseconds, got "NaN"',
    'RangeError: view.times: "rightBars" must be 0 or more, got -1',
    'TypeError: view.times: unknown option "until"',
    'TypeError: view.times: "from" needs a day like "2026-03-12" or a time in milliseconds, got "undefined"',
  ]);
  expect(await errors(page)).toEqual([]);
});
