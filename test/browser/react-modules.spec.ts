// The modules of a chart in React, and the ref that gives access to them.
import { expect } from '@playwright/test';
import type { ChartModule } from '../../src/module-types.ts';
import type { Chart } from '../../src/types.ts';
import type { Counter } from '../helpers/counter.ts';
import { nextFrame } from './chart-setup.ts';
import { calls, expectLive, mount, onEachReact, open, seen, test } from './react-setup.ts';
import { loads } from './wrapper-setup.ts';
import { testModules } from './wrapper-modules.ts';

type Counting = ChartModule<'counter', Counter>;

declare global {
  interface Window {
    loads: number; // of a lazy module
    gone: boolean; // its file
    missing(): Promise<ChartModule>;
    choose(symbol: string): void;
  }
}

onEachReact((version) => {
  testModules((page) => open(page, version));

  test('the ref gives the chart with its typed modules, and null after unmounting', async ({ page }) => {
    await open(page, version);
    const result = await page.evaluate(() => {
      const { react, harness } = window;
      const [first, second] = [harness.counter(), harness.counter()];
      const ref: { current: Chart<Counting> | null } = { current: null };
      const found: unknown[] = [];
      const { unmount } = react.mount(
        { modules: [first], ref },
        {
          useProps(props) {
            // The components around it find the chart in their effects.
            react.useEffect(() => void found.push(ref.current!.modules.counter!.add(5)), []);
            return props;
          },
        },
      );
      unmount();

      const given: unknown[] = [];
      const inline = (name: string) => (chart: Chart | null) => void given.push([name, chart && 'chart']);
      const app = react.mount({ modules: [second], ref: inline('a') });
      app.set({ ref: inline('b') });
      // One that cleans up itself. The chart still works then.
      app.set({
        ref: (chart) => {
          const { counter } = (chart as Chart<Counting>).modules;
          given.push(['c', counter!.add(1)]);
          return () => void given.push(['c', counter!.add(2)]);
        },
      });
      app.unmount();
      return { found, left: ref.current, given, calls: [first.seen.calls, second.seen.calls], html: app.box.innerHTML };
    });
    expect(result).toEqual({
      found: [1],
      left: null,
      given: [
        ['a', 'chart'],
        ['a', null],
        ['b', 'chart'],
        ['b', null],
        ['c', 1],
        ['c', 2],
      ],
      calls: [[5], [1, 2]],
      html: '',
    });
  });

  test('modules that are new on every render: one warning, and it names useMemo', async ({ page, logged }) => {
    await mount(page, version);
    await page.evaluate(() => {
      for (let i = 0; i < 10; i++) {
        window.app.set({ modules: window.react.look() });
      }
    });
    await expect.poll(() => logged.splice(0)).toEqual([expect.stringMatching(/^candlespan: "modules" .*useMemo/)]);
    expect((await seen(page)).charts).toBe(1);
  });

  test('loaders written inline, the file of one is gone and onError sets state: a request every 2 s, the others stay on the chart', async ({
    page,
    logged,
  }) => {
    await page.clock.install();
    await open(page, version);
    const start = await page.evaluate(() => {
      const { react, harness } = window;
      Object.assign(window, { loads: 0, gone: true });
      window.app = react.mount(
        {},
        {
          useProps(props) {
            const [, setError] = react.useState<unknown>();
            const look = async () => harness.theme(harness.light);
            const works = async () => harness.study('works');
            const load = async () => {
              window.loads++;
              await new Promise((resolve) => setTimeout(resolve, 50));
              if (window.gone) {
                throw new Error('404');
              }
              return harness.study('back');
            };
            return { ...props, modules: [...props.modules!, look, works, load], onError: setError };
          },
        },
      );
      return performance.now();
    });
    const shown = new Set<string>();
    for (let i = 0; i < 80; i++) {
      await page.clock.runFor(250);
      const now = await page.evaluate(() => {
        const chart = window.app.box.querySelector('[role=group]')!;
        return `${getComputedStyle(chart).backgroundColor}, study ${chart.textContent!.includes('works')}`;
      });
      // React and the loaders do not follow the clock of the test: on a busy machine the study comes after the first look.
      if (shown.size || now.endsWith('true')) {
        shown.add(now);
      }
    }
    expect([...shown]).toEqual(['rgb(255, 255, 255), study true']);
    const { loads, seconds } = await page.evaluate(
      (start) => ({ loads: window.loads, seconds: (performance.now() - start) / 1000 }),
      start,
    );
    expect(loads).toBeLessThanOrEqual(5 + seconds / 2); // the first one and four free changes
    expect(loads).toBeGreaterThan(5);
    expect(logged.splice(0)).toEqual([expect.stringMatching(/^candlespan: "modules" .*useMemo/)]);

    // The newest list has its turn after the pause.
    await page.evaluate(() => {
      window.gone = false;
      window.app.set({ modules: [window.harness.language(window.harness.pl)] });
    });
    for (let i = 0; i < 10; i++) {
      await page.clock.runFor(250);
    }
    await expect(page.locator('[data-part=legend-row]')).toHaveText([/^works/, /^back/]);
    await expect(page.locator('[role=group]')).toHaveAttribute('lang', 'pl');
  });

  test('a saved indicator that is gone, in a list made on every render, and onError sets state: a new list every 2 s', async ({
    page,
    logged,
  }) => {
    await page.clock.install();
    await open(page, version);
    await page.evaluate(() => {
      const { react, harness } = window;
      window.loads = 0;
      window.app = react.mount(
        {},
        {
          useProps(props) {
            const [, setError] = react.useState<unknown>();
            window.loads++;
            const saved = harness.indicators({
              available: [harness.sma],
              initial: [{ id: 'sma' }, { id: 'gone' as never }],
            });
            return { ...props, modules: [...props.modules!, saved], onError: setError };
          },
        },
      );
    });
    for (let i = 0; i < 40; i++) {
      await page.clock.runFor(250);
    }
    const loads = await page.evaluate(() => window.loads);
    expect(loads).toBeLessThanOrEqual(12); // the first one, four free changes, the one that waits, and one every 2 s
    await expect(page.locator('[data-part=legend-row]')).toHaveText([/^SMA 20/, /^gone/]);
    expect(logged.splice(0)).toEqual([expect.stringMatching(/^candlespan: "modules" .*useMemo/)]);
  });

  test('one module that failed long ago does not slow down the changes after it', async ({ page, logged }) => {
    await page.clock.install();
    await open(page, version);
    await page.evaluate(() => {
      const missing = async () => {
        throw new Error('404');
      };
      window.missing = missing;
      window.app = window.react.mount({ modules: [missing], onError: () => {} });
    });
    await page.clock.runFor(300);
    await page.clock.pauseAt(Date.now() + 3_600_000); // so one that waited would never come
    const shown = await page.evaluate(() =>
      Array.from({ length: 8 }, (_, i) => {
        const { app, harness, missing } = window;
        app.set({ modules: [harness.theme(i % 2 ? harness.dark : harness.light), missing] });
        return app.ref.current!.state.theme.background === (i % 2 ? harness.dark : harness.light).background;
      }),
    );
    expect(shown).toEqual(Array(8).fill(true));
    expect(logged.splice(0)).toHaveLength(1);
  });

  test('lazy modules that load are never slowed down, however often the list changes', async ({ page, logged }) => {
    await page.clock.install();
    await mount(page, version);
    await page.clock.pauseAt(Date.now() + 3_600_000); // so one that waited would never come
    const names = await page.evaluate(async () => {
      const { app, harness } = window;
      const chart = app.ref.current as unknown as Chart;
      const names: string[][] = [];
      for (let i = 0; i < 10; i++) {
        app.set({ modules: [async () => ({ ...harness.counter(), name: `lazy-${i}` })] });
        names.push(Object.keys(await chart.ready()));
      }
      return names;
    });
    expect(names).toEqual(Array.from({ length: 10 }, (_, i) => [`lazy-${i}`]));
    expect(logged.splice(0)).toHaveLength(1);
  });

  test('a lazy module in useMemo', async ({ page }) => {
    await open(page, version);
    await page.evaluate(() => {
      const { react, harness } = window;
      const module = harness.study('late');
      window.studies = [module];
      window.loads = 0;
      const load = () => {
        window.loads++;
        return new Promise<ChartModule>((resolve) => (window.arrive = () => resolve(module)));
      };
      window.app = react.mount(
        {},
        {
          useProps: (props) => ({ ...props, modules: react.useMemo(() => [...react.look(), () => load()], []) }),
        },
      );
    });
    // The chart does not wait for it.
    await expectLive(page);
    await expect(page.locator('[data-part=legend-row]')).toHaveCount(0);
    await page.evaluate(async () => {
      for (let i = 0; i < 10; i++) {
        window.app.set({});
      }
      window.arrive();
      await window.app.ref.current!.ready();
    });
    await expect(page.locator('[data-part=legend-row]')).toHaveText(/^late\d/);
    expect(await page.evaluate(() => [window.loads, window.studies[0]!.seen.attached])).toEqual([1, 1]);
    expect(await seen(page)).toMatchObject({ charts: 1, parent: 11 });
  });

  test('{ title, load } in useMemo: loading, then its API in the ref', async ({ page }) => {
    await open(page, version);
    await page.evaluate(() => {
      const { react, harness } = window;
      window.loads = 0;
      const load = () => {
        window.loads++;
        return new Promise<Counting>((resolve) => (window.arrive = () => resolve(harness.counter())));
      };
      window.app = react.mount(
        {},
        {
          useProps: (props) => ({
            ...props,
            modules: react.useMemo(() => [...react.look(), { title: 'Orders', load }], []),
          }),
        },
      );
    });
    await expectLive(page);
    await nextFrame(page);
    await expect(page.locator('[data-part=legend-row]')).toHaveText('Orders: loading');
    const count = await page.evaluate(async () => {
      for (let i = 0; i < 10; i++) {
        window.app.set({});
      }
      window.arrive();
      const chart = window.app.ref.current as unknown as Chart<Counting>;
      await chart.ready();
      return chart.modules.counter!.add(5);
    });
    expect(count).toBe(1);
    await expect(page.locator('[data-part=legend-row]')).toHaveCount(0);
    expect(await page.evaluate(() => window.loads)).toBe(1);
  });

  test('StrictMode: the API is the one of the chart that stays, and no message is left', async ({ page }) => {
    await open(page, version);
    const calls = await page.evaluate(async () => {
      const { react, harness } = window;
      const loaded: ReturnType<typeof harness.counter>[] = [];
      const load = async () => {
        loaded.push(harness.counter());
        return loaded.at(-1)!;
      };
      const modules = [...react.look(), { title: 'Orders', load }];
      window.app = react.mount({ modules }, { wrap: (tree) => react.createElement(react.StrictMode, null, tree) });
      const chart = window.app.ref.current as unknown as Chart<Counting>;
      await chart.ready();
      chart.modules.counter!.add(5);
      return loaded.map(({ seen }) => seen.calls);
    });
    // Both charts have loaded it, and the first one is gone.
    expect(calls).toEqual([[], [5]]);
    await expectLive(page);
    await nextFrame(page);
    await expect(page.locator('[data-part=legend-row]')).toHaveCount(0);
  });

  test('the symbol changed by the search module reaches the state of the app and comes back without a second load', async ({
    page,
  }) => {
    await open(page, version);
    await page.evaluate(() => {
      const { react, harness } = window;
      const search = harness.study('search');
      window.studies = [search];
      window.app = react.mount(
        { modules: window.studies },
        {
          useProps(props) {
            const [symbol, setSymbol] = react.useState('AAPL');
            document.title = symbol;
            return { ...props, symbol, onChange: (state) => setSymbol(state.symbol) };
          },
        },
      );
    });
    await expectLive(page);
    const before = (await loads(page)).length;
    await page.evaluate(() => window.studies[0]!.seen.chart!.update({ symbol: 'MSFT' }));
    await expect(page).toHaveTitle('MSFT');
    const load = ['unsubscribe', 'resolve MSFT', 'subscribe'];
    await expect.poll(async () => (await loads(page)).slice(before)).toEqual(load);
    await nextFrame(page);
    expect((await loads(page)).slice(before)).toEqual(load);
    expect(await page.evaluate(() => window.app.ref.current!.state.symbol)).toBe('MSFT');
  });

  for (const how of ['transition', 'message of a socket'] as const) {
    test(`onChange that compares first: a symbol set by a ${how} is not lost while the chart still loads the one before`, async ({
      page,
    }) => {
      await open(page, version);
      await page.evaluate((how) => {
        const { react, harness } = window;
        const bars = () => harness.generateBars(120, { step: 86_400_000 });
        const datafeed = react.feed();
        datafeed.getBars = async ({ before }) => {
          if (before !== undefined) {
            return [];
          }
          return datafeed.calls.at(-1) === 'resolve ETH'
            ? new Promise((resolve) => (window.arrive = () => resolve(bars())))
            : bars();
        };
        // The page needs more than the chart for SOL, and that is late. So React stays in the transition.
        let more: Promise<void> | undefined;
        let arrived = false;
        const readMore = () => {
          more ??= new Promise((resolve) => setTimeout(resolve, 200)).then(() => void (arrived = true));
          if (!arrived) {
            throw more;
          }
        };
        window.app = react.mount(
          { datafeed },
          {
            wrap: (tree) => react.createElement(react.Suspense, { fallback: 'loading' }, tree),
            useProps(props) {
              const [symbol, setSymbol] = react.useState('AAPL');
              const [, startTransition] = react.useTransition();
              window.choose = (next) =>
                how === 'transition' ? startTransition(() => setSymbol(next)) : setSymbol(next);
              if (how === 'transition' && symbol === 'SOL') {
                readMore();
              }
              const onChange: typeof props.onChange = (state) => {
                if (state.symbol !== symbol) {
                  setSymbol(state.symbol);
                }
              };
              return { ...props, symbol, className: symbol, onChange };
            },
          },
        );
      }, how);
      await expectLive(page);
      await page.evaluate(() => window.choose('ETH'));
      await page.waitForFunction(() => window.arrive !== undefined);
      await page.evaluate(() => {
        window.choose('SOL');
        window.arrive();
      });
      await expect(page.locator('.SOL > [role=group]')).toBeVisible();
      await expectLive(page);
      expect(await page.evaluate(() => window.app.ref.current!.state.symbol)).toBe('SOL');
      expect((await calls(page)).filter((call) => call.startsWith('resolve'))).toEqual([
        'resolve AAPL',
        'resolve ETH',
        'resolve SOL',
      ]);
    });
  }
});
