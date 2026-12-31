// When the chart of the React component begins and ends.
import { expect, type Page } from '@playwright/test';
import type { IndicatorsApi } from '../../src/indicators.ts';
import type { Chart } from '../../src/types.ts';
import { calls, expectLive, onEachReact, open, seen, test } from './react-setup.ts';
import { testLife } from './wrapper-life.ts';

declare global {
  interface Window {
    mode?: 'visible' | 'hidden'; // of the Activity around the chart
  }
}

/** How often each kind of call was made. */
async function counted(page: Page): Promise<Record<string, number>> {
  const all = await calls(page);
  return Object.fromEntries([...new Set(all)].map((call) => [call, all.filter((each) => each === call).length]));
}

onEachReact((version) => {
  testLife((page) => open(page, version));

  test('Strict Mode: one live subscription after mounting, none after unmounting', async ({ page }) => {
    await open(page, version);
    await page.evaluate(() => {
      const { react } = window;
      window.app = react.mount({}, { wrap: (tree) => react.createElement(react.StrictMode, null, tree) });
    });
    await expectLive(page);
    // Both of them were mounted, so this is what Strict Mode is for.
    expect((await seen(page)).charts).toBe(2);
    await expect(page.locator('[role=group]')).toHaveCount(1);
    const mounted = await counted(page);
    expect(mounted.subscribe! - (mounted.unsubscribe ?? 0)).toBe(1);
    await page.evaluate(() => window.app.unmount());
    const { subscribe, unsubscribe } = await counted(page);
    expect(subscribe).toBe(unsubscribe);
    await expect(page.locator('[role=group]')).toHaveCount(0);
    expect(await page.evaluate(() => window.app.ref.current)).toBeNull();
  });

  if (version > 18) {
    test('hidden by Activity: no subscription. Shown again: a chart with the newest props', async ({ page }) => {
      await open(page, version);
      await page.evaluate(() => {
        const { react } = window;
        window.app = react.mount(
          {},
          {
            wrap: (children) => react.createElement(react.Activity, { mode: window.mode, children }),
          },
        );
      });
      await expectLive(page);
      const show = (mode: Window['mode'], symbol: string) =>
        page.evaluate(
          ({ mode, symbol }) => {
            window.mode = mode;
            window.app.set({ symbol });
          },
          { mode, symbol },
        );
      await show('hidden', 'AAPL');
      expect(await counted(page)).toMatchObject({ subscribe: 1, unsubscribe: 1 });
      expect(await page.evaluate(() => window.app.ref.current)).toBeNull();
      await show('hidden', 'MSFT');
      await page.evaluate(() => window.app.feed.pages.push(window.harness.generateBars(120, { step: 86_400_000 })));
      await show('visible', 'MSFT');
      await expectLive(page);
      expect(await counted(page)).toMatchObject({
        'resolve AAPL': 1,
        'resolve MSFT': 1,
        'bars latest': 2,
        subscribe: 2,
        unsubscribe: 1,
      });
    });

    test('hidden and shown again by Activity: the chart has the indicators that the trader added', async ({ page }) => {
      await open(page, version);
      await page.evaluate(() => {
        const { react, harness } = window;
        const available = [harness.sma, harness.rsi];
        const modules = [harness.indicators({ available, initial: [{ id: 'sma' }] })];
        window.app = react.mount(
          { modules },
          {
            wrap: (children) => react.createElement(react.Activity, { mode: window.mode, children }),
          },
        );
      });
      const active = () =>
        page.evaluate(() => {
          const { modules } = window.app.ref.current as unknown as Chart;
          return (modules as { indicators: IndicatorsApi }).indicators.active.map(({ id }) => id);
        });
      await page.evaluate(() => {
        const { modules } = window.app.ref.current as unknown as Chart;
        (modules as { indicators: IndicatorsApi }).indicators.add({ id: 'rsi' });
      });
      expect(await active()).toEqual(['sma', 'rsi']);
      for (const mode of ['hidden', 'visible'] as const) {
        await page.evaluate((mode) => {
          window.mode = mode;
          window.app.set({});
        }, mode);
      }
      expect((await seen(page)).charts).toBe(2);
      expect(await active()).toEqual(['sma', 'rsi']);
    });
  }

  test('a neighbor that suspends does not build the chart again', async ({ page }) => {
    await open(page, version);
    const result = await page.evaluate(() => {
      const { react } = window;
      const pause = () => new Promise((resolve) => setTimeout(resolve, 100));
      let waiting: Promise<unknown> | null = null;
      function Neighbor() {
        if (waiting) {
          throw waiting;
        }
        return 'neighbor';
      }
      window.app = react.mount(
        {},
        {
          wrap: (tree) =>
            react.createElement(react.Suspense, { fallback: 'loading' }, tree, react.createElement(Neighbor)),
        },
      );
      const { app } = window;
      const first = app.ref.current;
      app.feed.pages.push(...app.feed.pages);
      waiting = pause();
      app.set({ symbol: 'MSFT' });
      const hidden = app.box.textContent!.endsWith('loading');
      waiting = null;
      return { hidden, same: first !== null && app.ref.current === first };
    });
    expect(result).toEqual({ hidden: true, same: true });
    await expect(page.locator('body')).toContainText('neighbor');
    // React hands on the new props only now.
    await expect.poll(() => counted(page)).toMatchObject({ 'resolve MSFT': 1, 'bars latest': 2 });
    await expectLive(page);
    expect((await seen(page)).charts).toBe(1);
  });

  test('the chart has changed before the browser paints the page around it', async ({ page }) => {
    await open(page, version);
    const found = await page.evaluate(async () => {
      const { react } = window;
      const found: string[] = [];
      let setSymbol = (_: string) => {};
      const ref: { current: Chart | null } = { current: null };
      react.mount(
        { ref },
        {
          useProps(props) {
            const [symbol, set] = react.useState('AAPL');
            setSymbol = set;
            // The last thing before the paint. The chart is not there yet in the first render.
            react.useLayoutEffect(() => void (ref.current && found.push(`${symbol} ${ref.current.state.symbol}`)));
            return { ...props, symbol };
          },
        },
      );
      // Outside of an event, where React would run all effects at once.
      await new Promise((resolve) => setTimeout(resolve, 50));
      setSymbol('MSFT');
      await new Promise((resolve) => setTimeout(resolve, 50));
      return found;
    });
    expect(found).toEqual(['MSFT MSFT']);
  });

  test('an unknown timezone reaches the error boundary, at mount and at an update', async ({ page, logged }) => {
    await open(page, version);
    const result = await page.evaluate(async () => {
      const { react } = window;
      const { caught, wrap } = react.boundary();
      const atMount = react.mount({ timezone: 'Mars/Phobos' }, { wrap });
      const later = react.mount({}, { wrap });
      await new Promise((resolve) => setTimeout(resolve, 50));
      const before = later.box.textContent;
      later.set({ timezone: 'Mars/Deimos' });
      return {
        caught,
        texts: [atMount.box.textContent, later.box.textContent],
        drawn: before !== 'sorry',
        requests: atMount.feed.calls,
        ended: later.feed.calls.at(-1),
        refs: [atMount.ref.current, later.ref.current],
      };
    });
    expect(result).toEqual({
      caught: [
        expect.stringMatching(/^RangeError .*Mars\/Phobos/),
        expect.stringMatching(/^RangeError .*Mars\/Deimos/),
      ],
      texts: ['sorry', 'sorry'],
      drawn: true,
      requests: [],
      ended: 'unsubscribe',
      refs: [null, null],
    });
    // React says so too, in other words in every browser.
    expect(logged.splice(0)).not.toEqual([]);
  });

  test('a ref that throws reaches the error boundary and leaves no chart behind, at mount and later', async ({
    page,
    logged,
  }) => {
    await open(page, version);
    const result = await page.evaluate(async () => {
      const { react } = window;
      const { caught, wrap } = react.boundary();
      const pause = () => new Promise((resolve) => setTimeout(resolve, 50));
      const late: string[] = [];
      const broken = (when: string) => (chart: Chart | null) => {
        if (chart) {
          throw new Error(when);
        }
      };
      const onChange = () => late.push('onChange');
      const atMount = react.mount({ ref: broken('at mount'), onChange }, { wrap });
      const later = react.mount({}, { wrap });
      await pause();
      later.set({ ref: broken('later') });
      await pause();
      return {
        caught,
        late,
        texts: [atMount, later].map(({ box }) => box.textContent),
        requests: atMount.feed.calls,
        aborted: atMount.feed.signals.map((signal) => signal.aborted),
        ended: later.feed.calls.at(-1),
      };
    });
    expect(result).toEqual({
      caught: ['Error at mount', 'Error later'],
      late: [],
      texts: ['sorry', 'sorry'],
      requests: ['resolve AAPL'],
      aborted: [true],
      ended: 'unsubscribe',
    });
    expect(logged.splice(0)).not.toEqual([]);
  });
});
