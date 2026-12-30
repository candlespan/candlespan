// The Angular component: what every wrapper does, and what is of Angular alone. All of it with zone.js and without.
import { expect, type Page } from '@playwright/test';
import type { SettingsApi, VolumeSettings } from '../../src/volume.ts';
import type {} from './angular-page.ts';
import { nextFrame, noWebGl } from './chart-setup.ts';
import type {} from './modules-setup.ts';
import { button, testContent } from './wrapper-content.ts';
import { testLife } from './wrapper-life.ts';
import { testModules } from './wrapper-modules.ts';
import { testOptions } from './wrapper-options.ts';
import { prepareSaving, saves, testSaved } from './wrapper-saved.ts';
import { calls, expectLive, loads, seen, test } from './wrapper-setup.ts';

type VolumeApi = SettingsApi<VolumeSettings>;

declare global {
  interface Window {
    /** Where the page and the datafeed were called: inside of the zone or not. */
    places: Record<string, boolean>;
    loads: number;
  }
}

for (const [name, file] of [
  ['without zone.js', 'angular.html'],
  ['with zone.js', 'angular-zone.html'],
] as const) {
  test.describe(name, () =>
    testAll(file === 'angular-zone.html', async (page) => {
      await page.goto(`/test/browser/${file}`);
      await page.waitForFunction(() => window.angular);
    }),
  );
}

/** What the ErrorHandler of the page has got since the last call. */
const caught = (page: Page) => page.evaluate(() => window.angular.caught.splice(0));

function testAll(hasZone: boolean, open: (page: Page) => Promise<void>): void {
  testOptions(open);
  testModules(open);
  testLife(open);
  testSaved(open);
  testContent(open, { logsCaught: false });

  test('prices from a timer of the datafeed: no change detection. What the page is told runs in the zone', async ({
    page,
  }) => {
    await open(page);
    expect(await page.evaluate(() => window.angular.hasZone)).toBe(hasZone);
    await prepareSaving(page);
    await page.evaluate(() => {
      const { angular, harness } = window;
      window.places = {};
      const note = (what: string) => void (window.places[what] = angular.NgZone.isInAngularZone());
      const feed = angular.feed();
      const subscribe = feed.subscribeBars.bind(feed);
      const last = harness.generateBars(120, { step: 86_400_000 }).at(-1)!;
      feed.subscribeBars = (request, handlers) => {
        note('datafeed');
        let i = 0;
        const timer = setInterval(
          () => handlers.onBar({ ...last, close: last.close + ++i / 100, high: last.high + i / 100 }),
          5,
        );
        const end = subscribe(request, handlers);
        return () => (clearInterval(timer), end());
      };
      window.app = angular.mount({
        datafeed: feed,
        modules: [harness.volume()],
        onChange: () => note('onChange'),
        onError: () => note('onError'),
        onSave: () => note('onSave'),
        onReadout: () => note('onReadout'),
      });
    });
    await expectLive(page);
    await expect(page.locator('[role=group]')).toHaveAttribute('aria-label', /1D, \d/);
    await nextFrame(page);
    const before = await seen(page);
    const price = await page.locator('[data-part=legend]').textContent();
    await expect.poll(() => page.locator('[data-part=legend]').textContent()).not.toBe(price);
    await page.waitForTimeout(200);
    expect(await seen(page)).toEqual(before);
    await page.evaluate(() => {
      (window.app.ref.current!.modules as unknown as { volume: VolumeApi }).volume.set({ height: 0.4 });
      window.app.feed.emit({ time: 0, open: NaN, high: 1, low: 1, close: 1 });
    });
    const inside = hasZone;
    expect(await page.evaluate(() => window.places)).toEqual({
      datafeed: false,
      onReadout: false,
      onChange: inside,
      onError: inside,
      onSave: inside,
    });
  });

  test('a datafeed that is new in every check, in a page that shows the state: at most 10 requests in 20 s, one warning', async ({
    page,
    logged,
  }) => {
    await page.clock.install();
    await open(page);
    await page.evaluate(() => {
      const { angular } = window;
      window.catches = true;
      const calls: string[] = [];
      const feed = angular.feed({ calls });
      const state = angular.signal<unknown>(null);
      class Parent {
        readonly state = state;
        make() {
          return {
            symbol: 'AAPL',
            interval: '1D',
            modules: [],
            datafeed: angular.feed({ calls }),
            onChange: (now: unknown) => state.set(now),
          };
        }
      }
      angular.start(
        angular.component(Parent, {
          selector: 'app-loop',
          imports: [angular.CandlespanChart],
          template: '{{ state() }}<candlespan-chart [options]="make()" style="width: 800px; height: 500px" />',
        }),
      );
      Object.assign(window, { app: { feed } });
    });
    for (let i = 0; i < 80; i++) await page.clock.runFor(250);
    const loads = (await calls(page)).filter((call) => call === 'resolve AAPL').length;
    expect(loads).toBeLessThanOrEqual(10);
    expect(loads).toBeGreaterThan(1);
    // In development Angular says too that the value has changed after it was checked.
    for (const error of await caught(page)) expect(error).toMatch(/NG0?(100|103)/);
    expect(logged.splice(0)).toEqual([expect.stringMatching(/^candlespan: "datafeed" .*field of the component/)]);
  });

  test('a loader that fails and is new in every check, in a page that shows the error: a new list every 2 s', async ({
    page,
    logged,
  }) => {
    await page.clock.install();
    await open(page);
    await page.evaluate(() => {
      const { angular } = window;
      window.catches = true;
      window.loads = 0;
      const datafeed = angular.feed();
      const error = angular.signal<unknown>(null);
      class Parent {
        readonly error = error;
        make() {
          const load = async () => {
            window.loads++;
            throw new Error('404');
          };
          return {
            symbol: 'AAPL',
            interval: '1D',
            datafeed,
            modules: [load],
            onError: (now: unknown) => error.set(now),
          };
        }
      }
      angular.start(
        angular.component(Parent, {
          selector: 'app-loop',
          imports: [angular.CandlespanChart],
          template: '{{ error() }}<candlespan-chart [options]="make()" style="width: 800px; height: 500px" />',
        }),
      );
    });
    for (let i = 0; i < 40; i++) await page.clock.runFor(250);
    const loads = await page.evaluate(() => window.loads);
    expect(loads).toBeLessThanOrEqual(12);
    expect(loads).toBeGreaterThan(4);
    for (const error of await caught(page)) expect(error).toMatch(/NG0?(100|103)/);
    expect(logged.splice(0)).toEqual([expect.stringMatching(/^candlespan: "modules" .*field of the component/)]);
  });

  test('another symbol from a panel, or from the chart itself in a handler of the page: what the datafeed opens for it is outside of the zone', async ({
    page,
  }) => {
    await open(page);
    await page.evaluate(() => {
      const { angular } = window;
      Object.assign(window, { places: {}, news: [], newsFails: false });
      window.app = angular.mountContent();
      const { feed } = window.app;
      for (const name of ['resolveSymbol', 'getBars', 'subscribeBars'] as const) {
        const ask = feed[name].bind(feed) as (...args: unknown[]) => never;
        // Also after a timer, which stays in the zone that it was made in.
        feed[name] = (...args: unknown[]) => {
          const note = () => void (window.places[name] ||= angular.NgZone.isInAngularZone());
          setTimeout(note);
          note();
          return ask(...args);
        };
      }
    });
    await expectLive(page);
    await button(page, 'News').click();
    await expect(page.getByRole('region', { name: 'News' }).locator('output')).toHaveText('AAPL for Ann');
    const load = async (run: () => void) => {
      const count = (await loads(page)).length;
      await page.evaluate(run);
      await expect.poll(async () => (await loads(page)).slice(count)).toContain('subscribe');
    };
    await load(() => window.moveNews('MSFT'));
    await load(() => window.angular.act(() => window.app.ref.current!.update({ symbol: 'AAPL' })));
    await load(() => window.angular.act(() => window.app.ref.current!.reload()));
    expect(await page.evaluate(() => window.places)).toEqual({
      resolveSymbol: false,
      getBars: false,
      subscribeBars: false,
    });
  });

  test('an option that the chart refuses reaches the ErrorHandler, and the next good one counts', async ({ page }) => {
    await open(page);
    const states = await page.evaluate(() => {
      window.catches = true;
      const app = (window.app = window.angular.mount({ timezone: 'Mars/Phobos' }));
      const states = [app.ref.current && 'chart'];
      const now = () => void states.push(`${app.ref.current!.state.symbol} ${app.ref.current!.state.timezone}`);
      app.set({ timezone: 'UTC' });
      now();
      // Refused as a whole, so the symbol has to come with the next one.
      app.set({ timezone: 'Mars/Deimos', symbol: 'MSFT' });
      now();
      app.set({ timezone: 'Asia/Tokyo' });
      now();
      return states;
    });
    expect(states).toEqual([null, 'AAPL UTC', 'AAPL UTC', 'MSFT Asia/Tokyo']);
    expect(await caught(page)).toEqual([
      expect.stringContaining('Mars/Phobos'),
      expect.stringContaining('Mars/Deimos'),
    ]);
  });

  test('a symbol that a module has chosen reaches the page and comes back without a second load', async ({ page }) => {
    await open(page);
    await page.evaluate(() => {
      window.studies = [window.harness.study('search')];
      const app = (window.app = window.angular.mount({
        modules: window.studies,
        onChange: ({ symbol }) => app.set({ symbol }),
      }));
    });
    await expectLive(page);
    const before = (await loads(page)).length;
    await page.evaluate(() => window.studies[0]!.seen.chart!.update({ symbol: 'MSFT' }));
    const load = ['unsubscribe', 'resolve MSFT', 'subscribe'];
    await expect.poll(async () => (await loads(page)).slice(before)).toEqual(load);
    await nextFrame(page);
    expect((await loads(page)).slice(before)).toEqual(load);
    expect(await page.evaluate(() => [window.app.props.symbol, window.app.ref.current!.state.symbol])).toEqual([
      'MSFT',
      'MSFT',
    ]);
  });

  test('the state is there from the start, also without WebGL2, and gone with the chart', async ({ page }) => {
    await noWebGl(page);
    await open(page);
    const result = await page.evaluate(() => {
      const { angular } = window;
      const [datafeed, changes, texts] = [angular.feed(), [] as string[], [] as (string | null)[]];
      const isShown = angular.signal(true);
      let last!: InstanceType<typeof angular.CandlespanChart>;
      class Parent {
        readonly isShown = isShown;
        readonly options = {
          symbol: 'AAPL',
          interval: '1D',
          datafeed,
          onError() {},
          onChange: ({ status }: { status: string }) => void changes.push(status),
        };
        keep(chart: typeof last) {
          last = chart;
        }
      }
      const { box } = angular.start(
        angular.component(Parent, {
          selector: 'app-state',
          imports: [angular.CandlespanChart],
          template:
            '@if (isShown()) { <p>{{ box.state()?.status }} {{ box.chart() !== null }}{{ keep(box) }}</p><candlespan-chart #box [options]="options" style="height: 400px" /> }',
        }),
      );
      texts.push(box.querySelector('p')!.textContent);
      angular.act(() => isShown.set(false));
      return { texts, gone: [last.chart(), last.state()], calls: datafeed.calls, changes };
    });
    expect(result).toEqual({ texts: ['failed true'], gone: [null, null], calls: [], changes: [] });
  });

  test('an error that comes later in a panel costs only the panel, and one in a handler of an event nothing', async ({
    page,
  }) => {
    await open(page);
    await page.evaluate(() => {
      Object.assign(window, { news: [], newsFails: false, catches: true });
      window.app = window.angular.mountContent();
      window.app.set({ onError: ({ message }) => void window.news.push(message) });
    });
    await expectLive(page);
    await button(page, 'News').click();
    const panel = page.getByRole('region', { name: 'News' });
    await panel.locator('input').fill('abc');
    await panel.getByRole('button', { name: 'Fail' }).click();
    expect(await caught(page)).toEqual(['a press']);
    await expect(panel.locator('input')).toHaveValue('abc');
    await page.evaluate(() => window.breakNews());
    await expect(panel.getByRole('alert')).toContainText('Could not be shown');
    expect(await page.evaluate(() => window.news)).toEqual([
      'mounted',
      'unmounted',
      expect.stringContaining('no news'),
    ]);
    await panel.getByRole('button', { name: 'Retry' }).click();
    await expect(panel.locator('output')).toHaveText('AAPL for Ann');
    expect(await caught(page)).toEqual([]);
  });
}

test('a change after onSave was taken away, before the chart has heard of that: the old one has it', async ({
  page,
}) => {
  await page.goto('/test/browser/angular.html');
  await page.waitForFunction(() => window.angular);
  await prepareSaving(page);
  await page.evaluate(() => {
    const app = window.angular.mount(window.savingProps({}, true));
    window.app = app;
    window.angular.act(() => {
      app.choose({ onSave: undefined });
      (app.ref.current!.modules as unknown as { volume: VolumeApi }).volume.set({ height: 0.4 });
    });
  });
  expect(await saves(page)).toEqual([[{ layout: { volume: { height: 0.4 } } }, {}]]);
});
