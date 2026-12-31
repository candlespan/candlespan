// What a changed prop does to the chart of the React component.
import { expect } from '@playwright/test';
import { calls, onEachReact, open, test } from './react-setup.ts';
import { testOptions } from './wrapper-options.ts';

declare global {
  interface Window {
    live(): boolean[]; // of all charts on the page
    clickNext(): void; // the next symbol of a watchlist
  }
}

onEachReact((version) => {
  testOptions((page) => open(page, version));

  test('an unknown option and a symbol that is undefined reach the error boundary, a name with a hyphen is no option', async ({
    page,
    logged,
  }) => {
    await open(page, version);
    const result = await page.evaluate(async () => {
      const { react } = window;
      const { caught, wrap } = react.boundary();
      const named = react.mount({ 'data-testid': 'one', 'aria-label': 'Prices' } as object, { wrap });
      const wrong = [{ timeZone: 'Asia/Tokyo' }, { symbol: undefined }].map((props) =>
        react.mount(props as object, { wrap }),
      );
      await new Promise((resolve) => setTimeout(resolve, 50));
      named.set({ 'data-testid': 'two' } as object);
      return {
        caught,
        requests: wrong.map(({ feed }) => feed.calls),
        status: named.ref.current?.state.status,
        charts: named.seen.charts,
      };
    });
    expect(result).toEqual({
      caught: ['TypeError Unknown option "timeZone"', 'TypeError "symbol" cannot be undefined'],
      requests: [[], []],
      status: 'ready',
      charts: 1,
    });
    // React says so too, in other words in every browser.
    expect(logged.splice(0)).not.toEqual([]);
  });

  test('a datafeed that is new on every render while onChange sets state: at most 10 requests in 20 s, one warning', async ({
    page,
    logged,
  }) => {
    await page.clock.install();
    await open(page, version);
    await page.evaluate(() => {
      const { react } = window;
      const calls: string[] = [];
      window.app = react.mount(
        { datafeed: react.feed({ calls }) },
        {
          useProps(props) {
            const [, setState] = react.useState<unknown>();
            return { ...props, datafeed: react.feed({ calls }), onChange: setState };
          },
        },
      );
    });
    for (let i = 0; i < 80; i++) {
      await page.clock.runFor(250);
    }
    // Every load begins with this one.
    const loads = (await calls(page)).filter((call) => call === 'resolve AAPL').length;
    expect(loads).toBeLessThanOrEqual(10);
    expect(loads).toBeGreaterThan(5); // the first one, four free changes, and the newest datafeed still gets its turn
    expect(logged.splice(0)).toEqual([expect.stringMatching(/^candlespan: "datafeed" .*useMemo/)]);
  });

  for (const kind of ['one datafeed per exchange', 'useMemo per symbol', 'useMemo per interval'] as const) {
    // `test` fails for a warning.
    test(`a trader clicks through symbols or intervals, ${kind}: every one is live before the next click`, async ({
      page,
    }) => {
      await page.clock.install();
      await open(page, version);
      await page.evaluate((kind) => {
        const { react, harness } = window;
        const after = <T>(value: T) => new Promise<T>((resolve) => setTimeout(resolve, 100, value));
        /** Every symbol exists, every answer takes 100 ms. */
        const create = () => {
          const datafeed = react.feed();
          datafeed.resolveSymbol = (id) => after({ ...datafeed.info, id, name: id });
          datafeed.getBars = ({ before }) =>
            after(before === undefined ? harness.generateBars(120, { step: 86_400_000 }) : []);
          return datafeed;
        };
        const exchanges = [create(), create()];
        window.app = react.mount(
          { datafeed: exchanges[0]! },
          {
            useProps(props) {
              const [i, setIndex] = react.useState(0);
              // As after a click of a trader: rendered at once. Otherwise React waits for a turn that the clock of the test does not have.
              window.clickNext = () => react.flushSync(() => setIndex((i) => i + 1));
              const own = react.useMemo(() => ({ datafeed: create(), modules: react.look() }), [i]);
              if (kind === 'useMemo per interval') {
                return { ...props, interval: i % 2 ? '1h' : '1D', ...own };
              }
              return {
                ...props,
                symbol: `S${i}`,
                ...(kind === 'useMemo per symbol' ? own : { datafeed: exchanges[i % 2]! }),
              };
            },
          },
        );
      }, kind);
      const states: string[] = [];
      for (let i = 1; i <= 12; i++) {
        await page.evaluate(() => window.clickNext());
        for (let ms = 0; ms < 1700; ms += 100) {
          await page.clock.runFor(100);
        }
        states.push(
          await page.evaluate(() => {
            const { symbol, interval, live } = window.app.ref.current!.state;
            return `${symbol} ${interval} ${live}`;
          }),
        );
      }
      const after = (click: number) =>
        kind === 'useMemo per interval' ? `AAPL ${click % 2 ? '1h' : '1D'}` : `S${click} 1D`;
      expect(states).toEqual(states.map((_, i) => `${after(i + 1)} true`));
    });
  }

  // `test` fails for a warning.
  test('two charts, four new datafeeds each: every chart counts for itself', async ({ page }) => {
    await open(page, version);
    await page.evaluate(() => {
      const { react } = window;
      const apps = [react.mount(), react.mount()];
      for (let i = 0; i < 4; i++) {
        for (const app of apps) {
          app.set({ datafeed: react.feed() });
        }
      }
      window.live = () => apps.map(({ ref }) => ref.current!.state.live);
    });
    await expect.poll(() => page.evaluate(() => window.live())).toEqual([true, true]);
  });
});
