// The price above the chart and its change, which is counted from a price that the page gives.
import { expect, test, type Page } from '@playwright/test';
import type { QuoteBase } from '../../src/quote.ts';
import { confirmLive, control, expectCandles, nextFrame, open } from './chart-setup.ts';
import { errors } from './modules-setup.ts';

declare global {
  interface Window {
    bases: { id: string; signal: AbortSignal; answer(base: unknown): void }[];
  }
}

const box = (page: Page) => page.locator('[data-part=quote]');
const answer = (page: Page, index: number, base: Partial<QuoteBase> | null | 'fails') =>
  page.evaluate(([index, base]) => window.bases[index]!.answer(base), [index, base] as const);
const asked = (page: Page) => page.evaluate(() => window.bases.map(({ id, signal }) => [id, signal.aborted]));

/** The last close is 102.86. */
async function mountQuote(page: Page, polish = false): Promise<void> {
  await open(page);
  await page.evaluate((polish) => {
    const { mount, quote, language, pl } = window.harness;
    window.bases = [];
    const since = ({ id }: { id: string }, signal: AbortSignal) =>
      new Promise<QuoteBase | null>((resolve, reject) => {
        window.bases.push({
          id,
          signal,
          answer: (base) => (base === 'fails' ? reject(new Error('no close')) : resolve(base as QuoteBase)),
        });
      });
    window.chart = mount({ chart: { modules: [quote({ since }), ...(polish ? [language(pl)] : [])] } });
  }, polish);
  await expectCandles(page);
  await confirmLive(page);
}

test('the last price, and the change once its base is there, not that of the crosshair', async ({ page }) => {
  await mountQuote(page);
  await expect(box(page)).toHaveText('Last102.86');
  await answer(page, 0, { price: 100, day: '2026-12-23' });
  await expect(box(page)).toHaveText('Last102.86+2.86 (+2.86%)since Dec 23');
  await control(page, 'setCrosshair', { x: 200, y: 100 });
  await expect(box(page)).toContainText('102.86');
  await page.evaluate(() => {
    const last = window.harness.generateBars(120, { step: 86_400_000 }).at(-1)!;
    window.chart.feed.emit({ ...last, low: 95, close: 95 });
  });
  await expect(box(page)).toHaveText('Last95.00−5.00 (−5.00%)since Dec 23');
  await page.evaluate(() => window.chart.feed.disconnect());
  await expect(box(page)).toContainText('Not live');
  expect(await asked(page)).toEqual([['AAPL', false]]);
  // A day can have passed.
  await page.evaluate(() => window.chart.feed.reconnect());
  await expect.poll(() => asked(page)).toHaveLength(2);
  expect(await errors(page)).toEqual([]);
});

test('in Polish, and no share of a base at or below 0', async ({ page }) => {
  await mountQuote(page, true);
  await answer(page, 0, { price: 0, day: '2026-12-23' });
  await expect(box(page)).toHaveText('Ostatnia102,86+102,86od 23 gru');
});

test('another symbol: nothing of the one before, and its answer comes too late', async ({ page }) => {
  await mountQuote(page);
  await page.evaluate(() => {
    window.chart.feed.pages = [new Promise(() => {})];
    window.chart.chart.update({ symbol: 'MSFT' });
  });
  await expect(box(page)).toBeHidden();
  expect((await asked(page))[0]).toEqual(['AAPL', true]);
  await answer(page, 0, { price: 100, day: '2026-12-23' });
  await nextFrame(page);
  await expect(box(page)).toBeHidden();
});

test('a base that is over is asked for again, and there is no change until then', async ({ page }) => {
  await page.clock.install();
  await mountQuote(page);
  const until = await page.evaluate(() => Date.now() + 70_000);
  await answer(page, 0, { price: 100, day: '2026-12-23', until });
  await expect(box(page)).toContainText('since Dec 23');
  await page.clock.runFor(70_000);
  await expect.poll(() => asked(page)).toHaveLength(2);
  await expect(box(page)).not.toContainText('since');
  // One that is over at once is never shown, and not asked for without a pause.
  await answer(page, 1, { price: 101, day: '2026-12-24', until });
  await nextFrame(page);
  await expect(box(page)).toHaveText('Last102.86');
  await page.clock.runFor(55_000);
  expect(await asked(page)).toHaveLength(2);
  await page.clock.runFor(5_000);
  await expect.poll(() => asked(page)).toHaveLength(3);
});

test('a computer that slept past the end of a base: no change until the next one is there', async ({ page }) => {
  await page.clock.install();
  await mountQuote(page);
  await answer(page, 0, { price: 100, day: '2026-12-23', until: await page.evaluate(() => Date.now() + 3_600_000) });
  await expect(box(page)).toContainText('since Dec 23');
  await page.clock.fastForward(7_200_000);
  await expect.poll(async () => (await asked(page)).length).toBeGreaterThan(1);
  await expect(box(page)).not.toContainText('since');
});

/** The prices come back, and the base is asked for again. */
async function reconnect(page: Page, count: number): Promise<void> {
  await page.evaluate(() => window.chart.feed.disconnect());
  await expect(box(page)).toContainText('Not live');
  await page.evaluate(() => window.chart.feed.reconnect());
  await expect.poll(() => asked(page)).toHaveLength(count);
}

test('a base that still counts stays when the next question fails, and that is asked again after a minute', async ({
  page,
}) => {
  await page.clock.install();
  await mountQuote(page);
  await answer(page, 0, { price: 100, day: '2026-12-23', until: await page.evaluate(() => Date.now() + 3_600_000) });
  await expect(box(page)).toContainText('since Dec 23');
  await reconnect(page, 2);
  await answer(page, 1, 'fails');
  await expect.poll(() => errors(page)).toEqual([expect.stringContaining('no close')]);
  await expect(box(page)).toContainText('+2.86 (+2.86%)since Dec 23');
  await page.clock.runFor(60_000);
  await expect.poll(() => asked(page)).toHaveLength(3);
  await answer(page, 2, 'fails');
  await nextFrame(page);
  await page.clock.runFor(60_000);
  await expect.poll(() => asked(page)).toHaveLength(4);
  // Once, and not with every minute that a server is away.
  expect(await errors(page)).toHaveLength(1);
  await answer(page, 3, { price: 101, day: '2026-12-24' });
  await expect(box(page)).toContainText('since Dec 24');
});

test('a base that nobody knows the end of goes when the next question fails', async ({ page }) => {
  await mountQuote(page);
  await answer(page, 0, { price: 100, day: '2026-12-23' });
  await expect(box(page)).toContainText('since Dec 23');
  await reconnect(page, 2);
  await answer(page, 1, 'fails');
  await expect(box(page)).not.toContainText('since');
});

test('the question at the end of a base fails: it is asked again after a minute', async ({ page }) => {
  await page.clock.install();
  await mountQuote(page);
  await answer(page, 0, { price: 100, day: '2026-12-23', until: await page.evaluate(() => Date.now() + 70_000) });
  await expect(box(page)).toContainText('since Dec 23');
  await page.clock.runFor(70_000);
  await expect.poll(() => asked(page)).toHaveLength(2);
  await answer(page, 1, 'fails');
  await expect.poll(() => errors(page)).toHaveLength(1);
  await page.clock.runFor(60_000);
  await expect.poll(() => asked(page)).toHaveLength(3);
  await answer(page, 2, { price: 101, day: '2026-12-24' });
  await expect(box(page)).toContainText('since Dec 24');
});

test('a question without an answer ends after a minute, and a base goes at its end also meanwhile', async ({
  page,
}) => {
  await page.clock.install();
  await mountQuote(page);
  await answer(page, 0, { price: 100, day: '2026-12-23', until: await page.evaluate(() => Date.now() + 70_000) });
  await expect(box(page)).toContainText('since Dec 23');
  await page.clock.runFor(40_000);
  await reconnect(page, 2);
  await expect(box(page)).toContainText('since Dec 23');
  await page.clock.runFor(31_000);
  await expect(box(page)).not.toContainText('since');
  expect(await asked(page)).toEqual([
    ['AAPL', false],
    ['AAPL', false],
  ]);
  await page.clock.runFor(30_000);
  await expect
    .poll(() => asked(page))
    .toEqual([
      ['AAPL', false],
      ['AAPL', true],
    ]);
  await expect.poll(() => errors(page)).toEqual([expect.stringContaining('no answer within 60 seconds')]);
});

test('a failure and a wrong answer reach onError, and the price stays', async ({ page }) => {
  for (const [wrong, reason] of [
    ['fails', 'no close'],
    [{ price: 100, day: 'Dec 23' }, 'a day such as'],
    [{ day: '2026-12-23' }, 'a price'],
  ] as const) {
    await mountQuote(page);
    await answer(page, 0, wrong);
    await expect.poll(() => errors(page)).toEqual([expect.stringContaining(reason)]);
    await expect(box(page)).toHaveText('Last102.86');
  }
});

// At these widths the row has room for the buttons alone, and wraps with the price.
test('the row keeps its height while another interval or symbol loads', async ({ page }) => {
  await open(page);
  const seen = await page.evaluate(async () => {
    const { customButton, generateBars, intervalMenu, mount, quote } = window.harness;
    const thrown: string[] = [];
    window.addEventListener('error', ({ message }) => thrown.push(message));
    const frame = () => new Promise(requestAnimationFrame);
    const bars = generateBars(120, { step: 86_400_000 });
    const heights: number[][] = [];
    for (const width of [760, 780, 800, 820]) {
      const { box, chart } = mount({
        bare: true,
        width,
        chart: {
          datafeed: {
            resolveSymbol: async (name) => ({
              id: name,
              name,
              tickSize: 0.01,
              timezone: 'Etc/UTC',
              intervals: ['1h', '1D'],
            }),
            getBars: async ({ before }) => (before === undefined ? bars : []),
            subscribeBars: () => () => {},
          },
          modules: [
            quote(),
            customButton({ name: 'order', label: 'Open a new order ticket', onPress() {} }),
            customButton({ name: 'positions', label: 'Show my positions and orders', onPress() {} }),
            intervalMenu(),
          ],
        },
      });
      const row = box.querySelector('[data-part=quote]')!;
      while (!row.textContent) {
        await frame();
      }
      await frame();
      const canvas = box.querySelector('canvas')!;
      const own = new Set([canvas.clientHeight]);
      for (const change of [{ interval: '1h' }, { interval: '1D' }, { symbol: 'MSFT' }] as const) {
        chart.update(change);
        for (let i = 0; i < 6; i++) {
          own.add(canvas.clientHeight);
          await frame();
        }
      }
      heights.push([...own]);
      chart.destroy();
      box.remove();
    }
    return { thrown, heights: heights.map(({ length }) => length) };
  });
  expect(seen).toEqual({ thrown: [], heights: [1, 1, 1, 1] });
});
