// A changed datafeed and reload() load behind the picture.
import { expect, test, type Page } from '@playwright/test';
import type { ChartOptions, SymbolInfo } from '../../src/types.ts';
import {
  colored,
  confirmLive,
  expectCandles,
  mount,
  mountReporting,
  nextFrame,
  recordTexts,
  reported,
} from './chart-setup.ts';
import { at, move, shown } from './input-setup.ts';
import type { FakeDatafeed } from '../helpers/fake-datafeed.ts';

declare global {
  interface Window {
    next: FakeDatafeed;
    answer(): void; // lets window.next send its bars
  }
}

const root = (page: Page) => page.locator('[role=group]');
const legend = (page: Page) => page.locator('[data-part=legend]');
const mark = (page: Page) => page.getByRole('status');

/** Prepares window.next: bars of another price, with info of its own, that wait for window.answer(). */
async function prepare(
  page: Page,
  { bars = 120, price = 500, step = 86_400_000, info = { name: 'Next', tickSize: 0.1 } as Partial<SymbolInfo> } = {},
): Promise<void> {
  await page.evaluate(
    ({ bars, price, step, info }) => {
      const next = (window.next = new window.harness.FakeDatafeed());
      next.info = { ...next.info, id: 'NEXT', ...info };
      const page = window.harness
        .generateBars(bars, { step })
        .map(({ time }, i) =>
          i % 2
            ? { time, open: price, high: price + 1, low: price - 2, close: price - 1 }
            : { time, open: price - 1, high: price + 1, low: price - 2, close: price },
        );
      const answered = new Promise<void>((resolve) => (window.answer = resolve));
      const { getBars } = next;
      // The same for every load.
      next.getBars = (request, signal) => {
        next.pages = request.before === undefined ? [answered.then(() => page)] : [];
        return getBars.call(next, request, signal);
      };
    },
    { bars, price, step, info },
  );
}

const change = (page: Page) => page.evaluate(() => window.chart.chart.update({ datafeed: window.next }));

async function answer(page: Page): Promise<void> {
  await page.evaluate(() => window.answer());
  await nextFrame(page);
}

test('update({ datafeed }): canvas, zoom and focus stay, no blank frame', async ({ page }) => {
  await mount(page);
  await expectCandles(page);
  await root(page).focus();
  await page.keyboard.press('+');
  await page.mouse.move(...(await at(page, 300, 200)));
  await prepare(page);
  const before = await shown(page);
  await page.evaluate(() => {
    const { harness, chart } = window;
    const frames: string[] = [];
    const canvas = chart.canvas('base');
    Object.assign(window, { frames, canvas });
    const sample = () => {
      const legend = chart.box.querySelector('[data-part=legend]')!.textContent!;
      const stale = chart.box.querySelector('[role=status]')!.textContent;
      const picture = !harness.painted(canvas) ? 'blank' : harness.count(canvas, '#00ff00') ? 'candles' : 'no candles';
      const frame = `${picture}, ${legend.startsWith('Next') ? 'new' : 'old'}${stale && `, ${stale}`}`;
      if (frames.at(-1) !== frame) {
        frames.push(frame);
      }
      requestAnimationFrame(sample);
    };
    sample();
  });
  await change(page);
  await expect(mark(page)).toHaveText('Not live');
  await nextFrame(page);
  await answer(page);
  await expect(legend(page)).toContainText('Next');
  await expect(mark(page)).toHaveText('');
  expect(await page.evaluate(() => (window as unknown as { frames: string[] }).frames)).toEqual([
    'candles, old',
    'candles, old, Not live',
    'candles, new',
  ]);
  const after = await shown(page);
  expect(after.barWidth).toBe(before.barWidth);
  expect(after.crosshair).toEqual(before.crosshair);
  expect(after.range.min).toBeGreaterThan(490);
  await expect(root(page)).toBeFocused();
  expect(
    await page.evaluate(() => (window as unknown as { canvas: Element }).canvas === window.chart.canvas('base')),
  ).toBe(true);
});

test('a view that is scrolled back stays at its bar', async ({ page }) => {
  await mount(page);
  await expectCandles(page);
  await root(page).focus();
  for (let i = 0; i < 5; i++) {
    await page.keyboard.press('ArrowLeft');
  }
  const before = await shown(page);
  expect(before.rightOffset).toBeLessThan(-1);
  await prepare(page, { bars: 130 });
  await change(page);
  await answer(page);
  // Ten newer bars.
  expect((await shown(page)).rightOffset).toBeCloseTo(before.rightOffset - 10, 5);
});

test('chart.reload() loads the same symbol again', async ({ page }) => {
  await mountReporting(page);
  await expectCandles(page);
  const calls = await page.evaluate(async () => {
    const { feed, chart } = window.chart;
    const before = feed.calls.length;
    // As after a split.
    feed.pages = [
      window.harness
        .generateBars(120, { step: 86_400_000 })
        .map((bar) => ({ ...bar, open: 25, high: 26, low: 24, close: 25 })),
    ];
    chart.reload();
    await new Promise((resolve) => setTimeout(resolve, 50));
    return feed.calls.slice(before, before + 4);
  });
  expect(calls).toEqual(['unsubscribe', 'resolve AAPL', 'bars latest', 'subscribe']);
  await expect(legend(page)).toContainText('Close 25.00');
  expect(await reported(page)).toEqual(['AAPL/AAPL ready live', 'AAPL/AAPL ready -', 'AAPL/AAPL ready live']);
});

test('the accessible name says "Not live" during a reload', async ({ page }) => {
  await mount(page);
  await expectCandles(page);
  await expect(root(page)).toHaveAttribute('aria-label', /^AAPL, 1D, [\d.]+$/);
  const name = await root(page).getAttribute('aria-label');
  await prepare(page);
  await change(page);
  await expect(root(page)).toHaveAttribute('aria-label', `${name}, Not live`);
  await answer(page);
  await expect(root(page)).toHaveAttribute('aria-label', 'Next, 1D, 499.0');
});

type Texts = { texts: { text: string; x: number }[] };

/** The next swap ends not live, with prices around 25 and the name of the old symbol, as after a split. */
async function prepareSplit(page: Page): Promise<void> {
  await prepare(page, { price: 25, info: {} });
  await page.evaluate(() => {
    const { subscribeBars } = window.next;
    window.next.subscribeBars = (request, handlers) => {
      handlers.onDisconnect();
      return subscribeBars.call(window.next, request, handlers);
    };
  });
}

test('a focused chart is named with the new price after a swap that is not live', async ({ page }) => {
  await mount(page);
  await expectCandles(page);
  await root(page).focus();
  await prepareSplit(page);
  await change(page);
  await expect(root(page)).toHaveAttribute('aria-label', /^AAPL, 1D, 1\d\d\.\d\d, Not live$/);
  await answer(page);
  await expect(legend(page)).toContainText('Close\u00a024.00');
  await expect(root(page)).toHaveAttribute('aria-label', 'AAPL, 1D, 24.00, Not live');
});

test('crosshair, legend and a held drag go on with the new bars', async ({ page }) => {
  await recordTexts(page);
  await mount(page);
  await expectCandles(page);
  await prepareSplit(page);
  await move(page, 300, 200);
  await page.mouse.down();
  await move(page, 500, 200, 5);
  const before = await shown(page);
  await change(page);
  await expect(legend(page)).toHaveText(/Close\s1\d\d\.\d\d$/);
  await expect(mark(page)).toHaveText('Not live');
  // The old bars are drawn once more as not live. From here on only the swap draws.
  await nextFrame(page);
  await page.evaluate(async () => {
    (window as unknown as Texts).texts.length = 0;
    window.answer();
    await new Promise((resolve) => setTimeout(resolve));
  });
  await expect(legend(page)).toHaveText(/Open\s2[45]\.00 +High\s26\.00 +Low\s23\.00 +Close\s2[45]\.00$/);
  const prices = await page.evaluate(() =>
    (window as unknown as Texts).texts
      .map(({ text }) => text)
      .filter((text) => /^\d+\.\d\d$/.test(text))
      .map(Number),
  );
  // Axis, last price and crosshair.
  expect(prices.length).toBeGreaterThan(3);
  expect(Math.max(...prices)).toBeLessThan(30);
  expect((await shown(page)).rightOffset).toBeCloseTo(before.rightOffset, 5);
  await move(page, 508, 200);
  expect((await shown(page)).rightOffset).toBeCloseTo(before.rightOffset - 8 / before.barWidth, 5);
  await page.mouse.up();
});

test('the time axis keeps the old timezone until the swap', async ({ page }) => {
  await recordTexts(page);
  await mount(page, { step: 3_600_000, chart: { interval: '1h' } });
  await expectCandles(page);
  await nextFrame(page);
  const dayX = async () => {
    await nextFrame(page);
    return page.evaluate(() => (window as unknown as Texts).texts.filter(({ text }) => text === '5').at(-1)!.x);
  };
  const x = await dayX();
  await prepare(page, { price: 100, step: 3_600_000, info: { timezone: 'Asia/Tokyo' } });
  await change(page);
  await expect.poll(() => page.evaluate(() => window.next.calls)).toContain('bars latest');
  // A repaint with the new symbol already resolved.
  await page.evaluate(() => window.chart.setLook({ locale: 'en-GB' }));
  expect(await dayX()).toBe(x);
  await answer(page);
  // Midnight in Tokyo is nine hours, so nine bars of 8 px, earlier.
  expect(await dayX()).toBeCloseTo(x - 72, 5);
});

test('bars, info and state change in one step', async ({ page }) => {
  await mountReporting(page);
  await expectCandles(page);
  await prepare(page);
  const seen = await page.evaluate(async () => {
    const { chart, box, feed } = window.chart;
    const text = () => box.querySelector('[data-part=legend]')!.textContent!.replaceAll('\u00a0', ' ');
    const seen: string[] = [];
    chart.update({
      onChange: ({ info, status, live }) => {
        seen.push(`${info?.id} ${status} ${live ? 'live' : '-'}: ${text().replace(/ · Latest.*Close/, '')}`);
      },
    });
    // Older bars are asked for while the swap is drawn. A change from in there must not find half of it.
    const { getBars } = window.next;
    window.next.getBars = (request, signal) => {
      if (request.before !== undefined) {
        window.chart.setLook({ theme: 'light' });
      }
      return getBars.call(window.next, request, signal);
    };
    chart.update({ datafeed: window.next });
    // The old feed goes on for a while.
    feed.emit({ time: Date.UTC(2027, 0, 1), open: 1, high: 2, low: 1, close: 2 });
    await new Promise((resolve) => setTimeout(resolve, 50));
    window.answer();
    await new Promise((resolve) => setTimeout(resolve, 50));
    return seen;
  });
  expect(seen).toEqual([
    expect.stringMatching(/^AAPL ready -: AAPL · 1D \d+\.\d\d$/),
    'NEXT ready live: Next · 1D 499.0',
  ]);
});

test('a reload with the same symbol info: no report but "Not live", and the same info object', async ({ page }) => {
  await mountReporting(page);
  await expectCandles(page);
  const same = await page.evaluate(async () => {
    const { chart, feed } = window.chart;
    const before = chart.state.info;
    feed.pages = [window.harness.generateBars(120, { step: 86_400_000 })];
    chart.reload();
    while (!chart.state.live) {
      await new Promise(requestAnimationFrame);
    }
    return window.states.map(({ info }) => info === before);
  });
  expect(await reported(page)).toEqual(['AAPL/AAPL ready live', 'AAPL/AAPL ready -', 'AAPL/AAPL ready live']);
  expect(same).toEqual([true, true, true]);
});

test('a new datafeed that fails leaves no old bars', async ({ page }) => {
  await mountReporting(page);
  await expectCandles(page);
  await prepare(page);
  await page.evaluate(() => {
    const { resolveSymbol } = window.next;
    window.next.resolveSymbol = () => Promise.reject(new Error('Expired token'));
    window.chart.chart.update({ datafeed: window.next });
    Object.assign(window, { repair: () => (window.next.resolveSymbol = resolveSymbol) });
  });
  await expect(page.locator('[data-part=message]')).toContainText('Expired token');
  await nextFrame(page);
  for (const color of ['#00ff00', '#ff0000']) {
    expect(await colored(page, color)).toBe(0);
  }
  await expect(legend(page)).toHaveText('AAPL · 1D');
  await expect(root(page)).toHaveAttribute('aria-label', 'AAPL, 1D');
  expect((await reported(page)).slice(1)).toEqual(['AAPL/AAPL ready -', 'AAPL/null failed -']);
  // In one go: the chart also asks again by itself, and then the button is gone.
  await page.getByRole('button', { name: 'Retry' }).evaluate((button: HTMLElement) => {
    (window as unknown as { repair(): void }).repair();
    button.click();
  });
  await answer(page);
  await expect(legend(page)).toContainText('Next · 1D');
  await expectCandles(page);
  await expect(page.locator('[data-part=message] > div')).toHaveText('');
});

test('symbol and datafeed in one update clear the chart at once', async ({ page }) => {
  await mountReporting(page);
  await expectCandles(page);
  await prepare(page);
  const cleared = await page.evaluate(() => {
    const { chart, box, canvas } = window.chart;
    chart.update({ symbol: 'MSFT', datafeed: window.next });
    return [window.harness.painted(canvas('base')), box.querySelector('[data-part=legend]')!.textContent];
  });
  expect(cleared).toEqual([0, 'MSFT · 1D']);
  await answer(page);
  expect(await page.evaluate(() => window.next.calls.slice(0, 3))).toEqual([
    'resolve MSFT',
    'bars latest',
    'subscribe',
  ]);
  expect((await reported(page)).slice(1)).toEqual(['MSFT/null loading -', 'MSFT/NEXT ready live']);
});

/** Runs `act` inside `moment` of a change to window.next. A third datafeed, LAST, waits in window.last. */
async function interrupt(page: Page, moment: string, act: 'reload' | 'update' | 'theme' | 'destroy'): Promise<void> {
  await mountReporting(page);
  await expectCandles(page);
  await confirmLive(page);
  await prepare(page);
  await page.evaluate(
    async ({ moment, act }) => {
      const { chart } = window.chart;
      const last = new window.harness.FakeDatafeed();
      last.info = { ...last.info, id: 'LAST' };
      last.pages = [window.harness.generateBars(120, { step: 86_400_000 })];
      Object.assign(window, { last });
      let pending = true;
      const run = () => {
        if (!pending) {
          return;
        }
        pending = false;
        if (act === 'reload') {
          chart.reload();
        }
        if (act === 'update') {
          chart.update({ datafeed: last });
        }
        if (act === 'theme') {
          window.chart.setLook({ theme: 'light' });
        }
        if (act === 'destroy') {
          chart.destroy();
        }
      };
      const changes: Partial<ChartOptions> = {
        onChange: (state) => {
          window.states.push(state);
          if (moment === (state.live ? 'swap' : 'not live')) {
            run();
          }
        },
      };
      // The subscription of the first datafeed is closed by its own unsubscribe, which a test cannot replace later.
      const { calls } = window.chart.feed;
      calls.push = (...added: string[]) => {
        if (moment === 'unsubscribe' && added[0] === 'unsubscribe') {
          run();
        }
        return Array.prototype.push.apply(calls, added);
      };
      const { resolveSymbol } = window.next;
      window.next.resolveSymbol = (symbol, signal) => {
        if (moment === 'resolveSymbol') {
          run();
        }
        return resolveSymbol.call(window.next, symbol, signal);
      };
      window.states = [];
      chart.update(changes);
      chart.update({ datafeed: window.next });
      window.answer();
      await new Promise((resolve) => setTimeout(resolve, 100));
    },
    { moment, act },
  );
}

for (const moment of ['not live', 'unsubscribe', 'resolveSymbol', 'swap']) {
  test(`update and reload inside ${moment}`, async ({ page }) => {
    const middle = moment === 'swap' ? ['AAPL/NEXT ready live', 'AAPL/NEXT ready -'] : [];
    await interrupt(page, moment, 'update');
    expect(await reported(page)).toEqual(['AAPL/AAPL ready -', ...middle, 'AAPL/LAST ready live']);
    await interrupt(page, moment, 'reload');
    expect(await reported(page)).toEqual(['AAPL/AAPL ready -', ...middle, 'AAPL/NEXT ready live']);
    // What does not load must not end the load it interrupts.
    await interrupt(page, moment, 'theme');
    const reports = await reported(page);
    expect([...new Set(reports)]).toEqual(['AAPL/AAPL ready -', 'AAPL/NEXT ready live']);
    expect(reports.length).toBe(3);
  });

  test(`destroy inside ${moment}`, async ({ page }) => {
    const errors: string[] = [];
    page.on('pageerror', (error) => errors.push(error.message));
    page.on('console', (message) => message.type() === 'error' && errors.push(message.text()));
    await interrupt(page, moment, 'destroy');
    expect(await reported(page)).toEqual(['AAPL/AAPL ready -', ...(moment === 'swap' ? ['AAPL/NEXT ready live'] : [])]);
    const left = await page.evaluate(() => {
      const { box, feed } = window.chart;
      const open = [feed, window.next].map(({ calls }) => {
        const count = (name: string) => calls.filter((call) => call === name).length;
        return count('subscribe') - count('unsubscribe');
      });
      return [box.childNodes.length, ...open];
    });
    expect(left).toEqual([0, 0, 0]);
    expect(errors).toEqual([]);
  });
}
