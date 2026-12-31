// Scripts over a longer time and in more than one chart, with the real sandbox.
import { expect, type Page } from '@playwright/test';
import type { Scripts } from '../../src/scripts.ts';
import { onEachReact, open as openReact, test } from './react-setup.ts';
import { open } from './chart-setup.ts';
import type { MountOptions } from './page.ts';

declare global {
  interface Window {
    /** The list of a page with "Two averages" in it, and with a script that never ends. */
    timed: Scripts;
    timedPage: {
      /** What went to the sandbox: a channel for each Worker, and a message for each run. */
      readonly sent: { workers: number; runs: number };
      /** Another tab is in front, or this one again. */
      show(isSeen: boolean): void;
      /** Only for the clock of the charts, and with timers of 5 s or more. */
      moveOn(milliseconds: number): void;
    };
    /** What the rows of an element say: our own averages, and those of the script. */
    timedNumbers(box: Element): { own: string[]; script: string[] };
    /** Another price of the newest bar in every chart. */
    timedPrice(close: number): void;
  }
}

test.beforeEach(async ({ page }) => {
  await page.addInitScript(() => {
    if (window !== top) {
      return;
    }
    const [now, set, clear, frame] = [
      performance.now.bind(performance),
      setTimeout.bind(window),
      clearTimeout.bind(window),
      requestAnimationFrame.bind(window),
    ];
    const sent = { workers: 0, runs: 0 };
    const long = new Map<number, { readonly at: number; readonly run: () => void }>();
    let ahead = 0;
    let held: FrameRequestCallback[] | null = null;
    performance.now = () => now() + ahead;
    Object.assign(window, {
      setTimeout(run: () => void, milliseconds = 0, ...rest: unknown[]) {
        const id = Number(set(() => (long.delete(id), run.apply(null, rest as [])), milliseconds));
        if (milliseconds >= 5000) {
          long.set(id, { at: performance.now() + milliseconds, run });
        }
        return id;
      },
      clearTimeout: (id: number) => (long.delete(id), clear(id)),
      requestAnimationFrame: (run: FrameRequestCallback) => (held ? held.push(run) : frame(run)),
      MessageChannel: class extends MessageChannel {
        constructor() {
          super();
          sent.workers++;
        }
      },
    });
    const { postMessage } = MessagePort.prototype;
    MessagePort.prototype.postMessage = function (message: unknown, more?: object) {
      if (Object(message).series) {
        sent.runs++;
      }
      postMessage.call(this, message, more);
    };
    window.timedPage = {
      sent,
      show(isSeen) {
        Object.defineProperty(document, 'hidden', { configurable: true, get: () => !isSeen });
        const waiting = held ?? [];
        held = isSeen ? null : [];
        document.dispatchEvent(new Event('visibilitychange'));
        for (const run of waiting) {
          requestAnimationFrame(run);
        }
      },
      moveOn(milliseconds) {
        ahead += milliseconds;
        for (const [id, { at, run }] of [...long].sort(([, a], [, b]) => a.at - b.at)) {
          if (at > performance.now() || !long.delete(id)) {
            continue;
          }
          clear(id);
          run();
        }
      },
    };
    window.timedNumbers = (box) => {
      const texts = [...box.querySelectorAll('[data-part=legend-row]')].map((row) => row.textContent);
      const script = texts.find((text) => text.startsWith('Two averages 10 30'))?.slice('Two averages 10 30'.length);
      // The length stands right in front of the number.
      return {
        own: texts.flatMap((text) => /^EMA [13]0(\d+\.\d\d)$/.exec(text)?.[1] ?? []),
        script: script?.match(/\d+\.\d\d/g) ?? [],
      };
    };
  });
});

/** `window.timed`, on a page that is open. */
const makeScripts = (page: Page) =>
  page.evaluate(() => {
    const averages = window.harness.stored();
    const code = `const { script } = require('@candlespan/scripts/sdk')
exports.default = script({ plots: { quick: { type: 'line' } }, start() { for (;;) {} } })`;
    const endless = {
      ...averages,
      id: 'script:endless',
      versionId: 'e1',
      name: 'Endless',
      source: null,
      program: { ...averages.program!, code },
    } as const;
    window.timed = window.harness.scripts({
      sandbox: '/sandbox.html',
      limits: { run: 10_000 },
      storage: { load: async () => [averages, endless] },
    });
  });

type Row = readonly [id: 'script:4f1c' | 'script:endless', inputs?: { fast: number }];
const AVERAGES: Row = ['script:4f1c'];

/** One more chart in `window.charts`, with our own averages and these. */
const addChart = (page: Page, rows: readonly Row[], options: Pick<MountOptions, 'bars'> = {}) =>
  page.evaluate(
    ({ rows, bars = 120 }) => {
      const { harness, timed } = window;
      const average = (length: number) => ({ id: 'ema', inputs: { length } }) as const;
      const initial = [average(10), average(30), ...rows.map(([id, inputs = {}]) => ({ id, inputs }))];
      const module = harness.indicators({ available: [harness.ema, timed], initial });
      window.charts ??= [];
      window.charts.push(
        harness.mount({ bars, step: 60_000, chart: { interval: '1m', timezone: 'Etc/UTC', modules: [module] } }),
      );
      const last = harness.generateBars(bars, { step: 60_000 }).at(-1)!;
      window.timedPrice = (close) => {
        for (const { feed } of window.charts) {
          feed.emit({ ...last, close, high: 500, low: 1 });
        }
      };
    },
    { rows, ...options },
  );

const numbers = (page: Page, chart: number) =>
  page.evaluate((chart) => window.timedNumbers(window.charts[chart]!.box), chart);
/** That the script and our own averages have the same numbers. */
async function expectSame(page: Page, chart = 0): Promise<void> {
  await expect(async () => {
    const { own, script } = await numbers(page, chart);
    expect(own).toHaveLength(2);
    expect(script).toEqual(own);
  }).toPass({ timeout: 10_000 });
}
const sent = (page: Page) => page.evaluate(() => ({ ...window.timedPage.sent }));

test('a hidden page for a minute, then seen: no old number in its first frame, the averages are asked for at once, and come', async ({
  page,
}) => {
  await open(page);
  await makeScripts(page);
  await addChart(page, [AVERAGES]);
  await expectSame(page);
  const seen = await page.evaluate(async () => {
    const { timedPage, timedPrice, timedNumbers, charts } = window;
    const look = () => timedNumbers(charts[0]!.box);
    const before = look();
    timedPage.show(false);
    timedPrice(150);
    timedPage.moveOn(60_000);
    timedPrice(200);
    const { workers } = timedPage.sent;
    timedPage.show(true);
    await new Promise(requestAnimationFrame);
    const first = look();
    for (let i = 0; i < 3; i++) {
      await new Promise(requestAnimationFrame);
    }
    return { before, first, asked: timedPage.sent.workers - workers };
  });
  expect(seen.first.own).not.toEqual(seen.before.own);
  // A dash, unless the answer was there already.
  if (seen.first.script.length) {
    expect(seen.first.script).toEqual(seen.first.own);
  }
  // In its first frames, by a new Worker: the one before had nothing to do for too long. How long the answer takes is up to the machine.
  expect(seen.asked).toBe(1);
  await expectSame(page);
});

test('two charts, one symbol, the same script: one Worker, and both have their numbers', async ({ page }) => {
  await open(page);
  await makeScripts(page);
  await addChart(page, [AVERAGES]);
  await addChart(page, [AVERAGES]);
  for (const price of [150, 200]) {
    await page.evaluate((price) => window.timedPrice(price), price);
    await expectSame(page, 0);
    await expectSame(page, 1);
  }
  expect((await sent(page)).workers).toBe(1);
});

onEachReact((version) => {
  test('a parent that renders 100 times starts no Worker and no run', async ({ page }) => {
    await openReact(page, version);
    await makeScripts(page);
    await page.evaluate(() => {
      const { harness, react, timed } = window;
      const module = harness.indicators({
        available: [harness.ema, timed],
        initial: [{ id: 'ema', inputs: { length: 10 } }, { id: 'ema', inputs: { length: 30 } }, { id: 'script:4f1c' }],
      });
      window.app = react.mount({ modules: [...react.look(), module] });
    });
    await expect(async () => {
      const { own, script } = await page.evaluate(() => window.timedNumbers(window.app.box));
      expect(own).toHaveLength(2);
      expect(script).toEqual(own);
    }).toPass({ timeout: 10_000 });
    const before = await sent(page);
    expect(before.runs).toBeGreaterThan(0);
    await page.evaluate(async () => {
      const { app } = window;
      for (let i = 0; i < 100; i++) {
        // As a parent that writes the list into its JSX: the same modules in another list.
        app.set({ modules: [...app.props.modules!] });
        if (i % 10 === 0) {
          await new Promise(requestAnimationFrame);
        }
      }
      await new Promise((resolve) => setTimeout(resolve, 300));
    });
    expect(await sent(page)).toEqual(before);
    expect(await page.evaluate(() => window.app.seen.parent)).toBeGreaterThan(100);
  });
});

test('50 charts made and destroyed: one iframe, and 71 s after the last one none', async ({ page }) => {
  let frames = 0;
  page.on('frameattached', () => frames++);
  await open(page);
  await makeScripts(page);
  for (let i = 0; i < 50; i++) {
    await addChart(page, [AVERAGES]);
    // Most of them go while their run is on its way.
    if (i % 10 === 0) {
      await expectSame(page);
    }
    await page.evaluate(() => {
      const { chart, box } = window.charts.pop()!;
      chart.destroy();
      box.remove();
    });
  }
  const iframes = page.locator('iframe');
  await page.evaluate(() => window.timedPage.moveOn(55_000));
  await expect(iframes).toHaveCount(1);
  await page.evaluate(async () => {
    const ended = new Promise((resolve) =>
      addEventListener('message', ({ data }) => data.is === 'ended' && resolve(null)),
    );
    window.timedPage.moveOn(6000);
    await ended;
    window.timedPage.moveOn(10_000);
  });
  await expect(iframes).toHaveCount(0);
  expect([frames, (await sent(page)).workers]).toEqual([1, 1]);
});

// No frames in a second: how many there are depends on what else the machine does.
test('four rows over 49,900 bars and a price every 100 ms, then a fifth that never ends: each price is there in the next frame', async ({
  page,
}) => {
  test.slow();
  await open(page);
  await makeScripts(page);
  const four = [10, 11, 12, 13].map((fast): Row => ['script:4f1c', { fast }]);
  for (const rows of [four, [...four, ['script:endless'] as const]]) {
    // With 50,000, which is the limit, nobody knows whether there are more, and the script does not run.
    await addChart(page, rows, { bars: 49_900 });
    await expectSame(page);
    const late = await page.evaluate(async () => {
      const { sent } = window.timedPage;
      const { box } = window.charts[0]!;
      const runs = sent.runs;
      const late: string[] = [];
      for (let i = 0; i < 20 || sent.runs - runs < 12; i++) {
        const price = (100 + i / 100).toFixed(2);
        window.timedPrice(Number(price));
        // The chart has asked for the first one before this does, and draws in it.
        await new Promise(requestAnimationFrame);
        const text = box.querySelector('[data-part=legend]')!.textContent!;
        if (!text.endsWith(price)) {
          late.push(`${price}: ${text}`);
        }
        await new Promise((resolve) => setTimeout(resolve, 100));
      }
      return late;
    });
    expect(late).toEqual([]);
    await expectSame(page);
    await page.evaluate(() => {
      const { chart, box } = window.charts.pop()!;
      chart.destroy();
      box.remove();
    });
  }
});
