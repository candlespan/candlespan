// The bars that are loaded, for the code of the page. Which ones have changed is in test/unit/view/bars.test.ts.
import { expect, test, type Page } from '@playwright/test';
import { nextFrame } from './chart-setup.ts';
import { days, mountView } from './view-setup.ts';

type Told = [symbol: string, count: number, changedFrom: number, complete: boolean] | null;
const told = async (page: Page) => {
  await nextFrame(page);
  return page.evaluate(() => window.changes.splice(0) as Told[]);
};
const last = days.at(-1)!;

test('the bars, then what each new price has changed, older ones, and nothing of an old symbol', async ({ page }) => {
  await mountView(page, { count: 3 });
  // The page beyond the plot comes by itself.
  await expect.poll(() => page.evaluate(() => window.view.bars.now!.bars.length)).toBe(200);
  await page.evaluate(
    () =>
      void window.view.bars.watch((now, changedFrom) =>
        window.changes.push(now && [now.symbol, now.bars.length, changedFrom, now.complete]),
      ),
  );
  const [first] = await told(page);
  expect(first).toEqual(['AAPL', 200, 0, false]);
  await page.evaluate((bar) => window.chart.feed.emit(bar), { ...last, close: last.close + 1, high: last.high + 5 });
  expect(await told(page)).toEqual([['AAPL', 200, 199, false]]);
  await page.evaluate((bar) => window.chart.feed.emit(bar), { ...last, time: last.time + 86_400_000 });
  expect(await told(page)).toEqual([['AAPL', 201, 200, false]]);
  // A frame with the same bars.
  await page.mouse.move(300, 200);
  await page.evaluate(() => window.chart.chart.update({ grid: { vertical: true } }));
  expect(await told(page)).toEqual([]);
  await page.evaluate(() => window.view.times.set({ from: '2026-01-01' }));
  expect((await told(page)).at(0)).toEqual(['AAPL', 301, 0, false]);
  await page.evaluate(() => void window.chart.chart.update({ symbol: 'OTHER' }));
  expect(await page.evaluate(() => [window.changes[0], window.view.bars.now])).toEqual([null, null]);
});

test('nobody can change what the chart has drawn', async ({ page }) => {
  await mountView(page);
  const frozen = await page.evaluate(() => {
    const now = window.view.bars.now!;
    return [now, now.bars, ...now.bars].every((each) => Object.isFrozen(each)) && now.bars.at(-1)!.close;
  });
  expect(frozen).toBe(last.close);
});

test('above the limit the oldest bars go once the newest is in view, and load again when the trader goes back', async ({
  page,
}) => {
  await mountView(page, { chart: { view: { maxBars: 1000 } } });
  // Like a server: the same question gets the same answer again.
  await page.evaluate((days) => {
    window.chart.feed.getBars = async ({ before = Infinity }) => days.filter(({ time }) => time < before).slice(-100);
  }, days);
  const count = () => page.evaluate(() => window.view.bars.now?.bars.length);
  const show = (from: number, to?: number) =>
    page.evaluate((range) => void window.view.times.set(range), {
      from: days[from]!.time,
      ...(to && { to: days[to]!.time }),
    });
  await show(200, 250);
  await expect.poll(count).toBe(900);
  await page.evaluate((last) => {
    for (let i = 1; i <= 250; i++) {
      window.chart.feed.emit({ ...last, time: last.time + i * 86_400_000 });
    }
  }, last);
  await expect.poll(count).toBe(1150);
  await page.evaluate(
    () =>
      void window.view.bars.watch((now, changedFrom) =>
        window.changes.push(now && [now.symbol, now.bars.length, changedFrom, now.complete]),
      ),
  );
  await show(900);
  await expect.poll(count).toBe(1000);
  expect((await told(page)).at(-1)).toEqual(['AAPL', 1000, 0, false]);
  const times = () => page.evaluate(() => window.view.bars.now!.bars.slice(0, 200).map(({ time }) => time));
  expect(await times()).toEqual(days.slice(250, 450).map(({ time }) => time));
  await show(200, 250);
  await expect.poll(count).toBe(1100);
  expect(await times()).toEqual(days.slice(150, 350).map(({ time }) => time));
});
