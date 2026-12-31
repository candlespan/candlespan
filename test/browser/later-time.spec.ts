// Values that come later on a real chart: what each frame shows while frames, bars, modules and gestures come and go.
import { expect, test, type Page } from '@playwright/test';
import type { FrameLayout } from '../../src/chart/frame-layout.ts';
import type { PaneSource } from '../../src/chart/panes.ts';
import type { Bar } from '../../src/types.ts';
import type { FakeCall } from '../helpers/fake-later.ts';
import { nextFrame, open } from './chart-setup.ts';
import { at, move } from './input-setup.ts';
import { expectLive, onEachReact, open as openReact, test as reactTest } from './react-setup.ts';

declare global {
  interface Window {
    /** A study on window.chart whose value is twice the close, and that answers when the test says so. */
    twice: {
      readonly bars: readonly Bar[];
      readonly module: ReturnType<Window['harness']['indicators']>;
      readonly calls: readonly FakeCall[];
      /** What its row says after every frame of the chart. */
      readonly texts: string[];
      /** Another price of the newest bar. */
      price(close: number): void;
      answer(call?: FakeCall): void;
      /** Answers until the study is not asked again. */
      settle(): Promise<void>;
      frames(count: number): Promise<void>;
      /** The list that the study is in arrives. */
      arrive(): void;
    };
    /** Timers that are waiting. */
    waitingTimers: Set<unknown>;
  }
}

/** With `source` it comes from a list that has not arrived, and `averages` draws Heikin-Ashi. */
async function mountTwice(page: Page, { source = false, averages = false } = {}): Promise<void> {
  await open(page);
  await page.evaluate(
    ({ source, averages }) => {
      const { harness } = window;
      const bars = harness.generateBars(120, { step: 86_400_000 });
      const { study, calls } = harness.fakeLater({ id: source ? 'list:flow' : 'flow', runs: 'price' });
      const texts: string[] = [];
      const { requestAnimationFrame } = window; // a test can hold back those of the chart
      const frames = async (count: number) => {
        for (let i = 0; i < count; i++) {
          await new Promise((resolve) => requestAnimationFrame.call(window, resolve));
        }
      };
      const list = new harness.FakeSource();
      const module = harness.indicators({ available: [source ? list : study], initial: [{ id: study.id }] });
      const { chartType, candles, heikinAshi } = harness.chartTypes;
      const type = averages ? [chartType({ available: [candles, heikinAshi], initial: 'heikin-ashi' })] : [];
      window.chart = harness.mount({ pages: [bars], chart: { timezone: 'Etc/UTC', modules: [...type, module] } });
      const { box, feed, chart } = window.chart;

      const { picture } = chart as unknown as { picture: { draw(): void } };
      const draw = picture.draw.bind(picture);
      picture.draw = () => {
        draw();
        // Without a size nothing is drawn.
        if (!box.offsetWidth) {
          return;
        }
        const rows = [...box.querySelectorAll('[data-part=legend-row]')].map((row) => row.textContent!);
        texts.push(rows.find((text) => text.startsWith('Order flow')) ?? '');
      };
      const answer = (call = calls.at(-1)!) =>
        call.answer({ type: 'values', values: { value: call.request.bars.map(({ close }) => 2 * close) }, warmup: 0 });
      const last = bars.at(-1)!;
      window.twice = {
        bars,
        module,
        calls,
        texts,
        answer,
        frames,
        arrive: () => list.set({ status: 'ready', groups: [{ title: { text: 'My list' }, indicators: [study] }] }),
        price: (close) =>
          feed.emit({ ...last, close, high: Math.max(last.high, close), low: Math.min(last.low, close) }),
        async settle() {
          for (let answered = -1; answered < calls.length;) {
            if (calls.length) {
              answer();
            }
            if (calls.length) {
              answered = calls.length;
            }
            await frames(4);
          }
        },
      };
    },
    { source, averages },
  );
  await expect.poll(() => page.evaluate(() => window.chart.chart.state.live)).toBe(true);
}

const row = (page: Page) => page.locator('[data-part=legend-row]').filter({ hasText: 'Order flow' });

for (const [name, isHidden, skipped] of [
  ['no frame for a minute, then one', false, 60_000],
  ['a chart that was display: none for 5 s', true, 5000],
] as const) {
  test(`${name}: a dash at the newest bar in the first frame, and the answer in full`, async ({ page }) => {
    await mountTwice(page);
    const seen = await page.evaluate(
      async ({ isHidden, skipped }) => {
        const { twice, chart, requestAnimationFrame } = window;
        await twice.settle();
        const before = twice.texts.at(-1);
        const { now } = performance;
        let ahead = 0;
        performance.now = () => now.call(performance) + ahead;
        const held: FrameRequestCallback[] = [];
        if (isHidden) {
          chart.box.style.display = 'none';
        } else {
          window.requestAnimationFrame = (run) => held.push(run);
        }
        await twice.frames(3);
        const from = twice.texts.length;
        for (let i = 1; i <= 5; i++) {
          twice.price(100 + i);
          ahead += skipped / 5;
          await twice.frames(2);
        }
        const during = twice.texts.length - from;
        chart.box.style.display = '';
        window.requestAnimationFrame = requestAnimationFrame;
        for (const run of held) {
          requestAnimationFrame(run);
        }
        const calls = twice.calls.length;
        while (twice.texts.length === from || twice.calls.length === calls) {
          await twice.frames(1);
        }
        const first = twice.texts[from];
        twice.answer();
        await twice.frames(4);
        return { before, during, first, answered: twice.texts.at(-1) };
      },
      { isHidden, skipped },
    );
    expect(seen).toEqual({
      before: expect.stringMatching(/^Order flow 3\d+\.\d+$/),
      during: 0,
      first: 'Order flow 3–',
      answered: 'Order flow 3210.0000',
    });
  });
}

/** The time that is in view, and the pixels of the main pane with its axis. */
const mainPane = (page: Page) =>
  page.evaluate(() => {
    const { picture } = window.chart.chart as unknown as { picture: { layout: FrameLayout } };
    const { view, panes } = picture.layout;
    const base = window.chart.canvas('base');
    const part = document.createElement('canvas');
    Object.assign(part, { width: base.width, height: panes[0]!.height * devicePixelRatio });
    part.getContext('2d')!.drawImage(base, 0, 0);
    return { ...view, pixels: part.toDataURL() };
  });

for (const how of ['drag', 'wheel'] as const) {
  test(`an answer during a ${how} of the chart: the picture does not jump`, async ({ page }) => {
    await mountTwice(page);
    await page.evaluate(() => window.twice.settle());
    let x = 300;
    /** 40 px to older bars. */
    const go = async () => {
      const { rightOffset } = await mainPane(page);
      if (how === 'drag') {
        await move(page, (x += 40), 200, 4);
      } else {
        await page.mouse.wheel(-40, 0);
      }
      await expect.poll(async () => (await mainPane(page)).rightOffset).not.toBe(rightOffset);
      await nextFrame(page);
      return (await mainPane(page)).rightOffset - rightOffset;
    };
    await page.mouse.move(...(await at(page, x, 200)));
    if (how === 'drag') {
      await page.mouse.down();
    }
    const first = await go();
    const calls = await page.evaluate(() => (window.twice.price(105), window.twice.calls.length));
    await expect.poll(() => page.evaluate(() => window.twice.calls.length)).toBe(calls + 1);
    await nextFrame(page);
    const before = await mainPane(page);
    await page.evaluate(() => window.twice.settle());
    await expect(row(page)).toHaveText(/\d$/);
    expect(await mainPane(page)).toEqual(before);
    expect(await go()).toBeCloseTo(first, 5);
  });
}

test('older bars load while a run is on its way: at every frame each value stands over its bar', async ({ page }) => {
  await mountTwice(page);
  const { wrong, frames } = await page.evaluate(async () => {
    const { twice, harness } = window;
    const { chart, feed } = window.chart;
    await twice.settle();
    const DAY = 86_400_000;
    const older = harness.generateBars(20, { step: DAY, start: twice.bars[0]!.time - 20 * DAY, seed: 2 });
    // From the start again, and the older page waits for the test.
    let arrive!: () => void;
    feed.pages = [[...twice.bars], new Promise((resolve) => (arrive = () => resolve(older)))];
    chart.reload();
    await twice.settle();

    const wrong: string[] = [];
    const frames: { bars: number; values: number }[] = [];
    const { host } = chart as unknown as { host: { panes: readonly PaneSource[] } };
    const layer = host.panes[1]!.layers[0]!;
    const { draw } = layer;
    layer.draw = (painter, frame) => {
      const { bars, x, y } = frame;
      let values = 0;
      const line = (points: ArrayLike<number>) => {
        for (let i = 0; i < points.length; i += 2) {
          if (Number.isNaN(points[i + 1])) {
            continue;
          }
          values++;
          const at = bars.findIndex((_, place) => x(place) === points[i]);
          // The newest one may be late.
          if (at < bars.length - 1 && Math.abs(points[i + 1]! - y(2 * bars[at]!.close)) > 0.01) {
            wrong.push(`bar ${at} of ${bars.length}`);
          }
        }
      };
      draw({ line, rect() {}, fill() {}, axisLabel() {}, text() {} }, frame);
      frames.push({ bars: bars.length, values });
      draw(painter, frame);
    };
    const prices = async () => {
      for (let i = 0; i < 5; i++) {
        twice.price(100 + i);
        await twice.frames(1);
      }
    };
    const { length } = twice.calls;
    await prices();
    while (twice.calls.length === length) {
      await twice.frames(1);
    }
    const run = twice.calls.at(-1)!;
    arrive();
    await twice.frames(3);
    await prices();
    if (run !== twice.calls.at(-1) || run.request.bars.length !== 120) {
      wrong.push('the run was not on its way');
    }
    twice.answer(run);
    await twice.frames(3);
    await prices();
    await twice.settle();
    return { wrong: wrong.slice(0, 5), frames };
  });
  expect(wrong).toEqual([]);
  expect([...new Set(frames.map(({ bars }) => bars))]).toEqual([120, 140]);
  expect(Math.min(...frames.map(({ values }) => values))).toBeGreaterThan(80);
});

test('chart.update({ modules }) without and with the module, 18 times during runs: no element, no timer, no call is left', async ({
  page,
}) => {
  await page.addInitScript(() => {
    const waiting = (window.waitingTimers = new Set<unknown>());
    const { setTimeout, clearTimeout } = window;
    Object.assign(window, {
      setTimeout(run: (...args: unknown[]) => void, ...rest: [number?, ...unknown[]]) {
        const id: unknown = setTimeout((...args: unknown[]) => (waiting.delete(id), run(...args)), ...rest);
        waiting.add(id);
        return id;
      },
      clearTimeout(id: number) {
        waiting.delete(id);
        clearTimeout(id);
      },
    });
  });
  await mountTwice(page);
  const left = () =>
    page.evaluate(() => ({
      elements: window.chart.box.querySelectorAll('*').length,
      timers: window.waitingTimers.size,
    }));
  await page.evaluate(async () => {
    await window.twice.settle();
    window.chart.chart.update({ modules: [] });
    await window.twice.frames(3);
  });
  const before = await left();
  const { calls, open } = await page.evaluate(async () => {
    const { twice, chart } = window;
    const first = twice.calls.length;
    // Three times each of the six ways below. More would show the same, and without a graphics card a frame takes WebKit 0.3 s.
    for (let i = 0; i < 18; i++) {
      const { length } = twice.calls;
      chart.chart.update({ modules: [twice.module] });
      while (twice.calls.length === length) {
        await twice.frames(1);
      }
      // Some of them have values, and a price that waits for the next one.
      if (i % 3 === 0) {
        twice.answer();
        await twice.frames(1);
        twice.price(100 + i);
      }
      if (i % 2) {
        await twice.frames(1);
      }
      chart.chart.update({ modules: [] });
    }
    const calls = twice.calls.length;
    for (const call of twice.calls) {
      twice.answer(call);
    }
    await new Promise((resolve) => setTimeout(resolve, 1200));
    return {
      calls: [calls - first >= 18, twice.calls.length - calls],
      open: twice.calls.filter(({ signal }) => !signal.aborted).length,
    };
  });
  expect({ calls, open }).toEqual({ calls: [true, 0], open: 0 });
  const after = await left();
  expect(after.elements).toBe(before.elements);
  // Those of the chart itself come to an end.
  expect(after.timers).toBeLessThanOrEqual(before.timers);
  await expect(row(page)).toHaveCount(0);
});

test('Heikin-Ashi on the chart: the request has the closes of the datafeed', async ({ page }) => {
  await mountTwice(page, { averages: true });
  await page.evaluate(() => window.twice.settle());
  const { type, asked, sent } = await page.evaluate(() => ({
    type: window.chart.chart.state.chartType,
    asked: window.twice.calls.at(-1)!.request.bars.map(({ close }) => close),
    sent: window.twice.bars.map(({ close }) => close),
  }));
  expect(type).toBe('heikin-ashi');
  expect(asked).toEqual(sent);
});

onEachReact((version) => {
  reactTest('a parent that renders 100 times makes no call', async ({ page }) => {
    await openReact(page, version);
    await page.evaluate(() => {
      const { react, harness } = window;
      const { study, calls } = harness.fakeLater({ runs: 'price' });
      const modules = [...react.look(), harness.indicators({ available: [study], initial: [{ id: 'flow' }] })];
      window.app = react.mount({ modules });
      Object.assign(window, { twice: { calls } });
    });
    await expectLive(page);
    await expect.poll(() => page.evaluate(() => window.twice.calls.length)).toBeGreaterThan(0);
    const seen = await page.evaluate(async () => {
      const { app, twice } = window;
      const frame = () => new Promise(requestAnimationFrame);
      for (let i = 0; i < 5; i++) {
        await frame();
      }
      const before = twice.calls.length;
      const { charts, parent } = app.seen;
      for (let i = 0; i < 100; i++) {
        app.set({ modules: [...app.props.modules!] });
        if (i % 5 === 0) {
          await frame();
        }
      }
      for (let i = 0; i < 5; i++) {
        await frame();
      }
      return {
        calls: twice.calls.length - before,
        isOpen: !twice.calls.at(-1)!.signal.aborted,
        charts: app.seen.charts - charts,
        renders: app.seen.parent - parent,
      };
    });
    expect(seen).toEqual({ calls: 0, isOpen: true, charts: 0, renders: 100 });
  });
});

test('a list that arrives while the chart loads another symbol: one row, asked for with the new bars only', async ({
  page,
}) => {
  await mountTwice(page, { source: true });
  await expect(row(page)).toHaveCount(0);
  const early = await page.evaluate(async () => {
    const { twice, harness } = window;
    const { chart, feed } = window.chart;
    const next = harness.generateBars(120, { step: 86_400_000, seed: 7 });
    let arrive!: () => void;
    feed.info = { ...feed.info, id: 'MSFT', name: 'Microsoft' };
    feed.pages = [new Promise((resolve) => (arrive = () => resolve(next)))];
    chart.update({ symbol: 'MSFT' });
    await twice.frames(2);
    twice.arrive();
    await twice.frames(3);
    const early = twice.calls.length;
    arrive();
    await twice.settle();
    return early;
  });
  expect(early).toBe(0);
  const { asked, close } = await page.evaluate(() => ({
    asked: [
      ...new Set(window.twice.calls.map(({ request: { symbol, bars } }) => `${symbol.id} ${bars.at(-1)!.close}`)),
    ],
    close: window.harness.generateBars(120, { step: 86_400_000, seed: 7 }).at(-1)!.close,
  }));
  expect(asked).toEqual([`MSFT ${close}`]);
  await expect(row(page)).toHaveText([`Order flow 3${(2 * close).toFixed(4)}`]);
});
