// The Svelte attachment: what every wrapper does, and what is of Svelte alone. Its components are in test/browser/svelte/.
import { expect, type Page } from '@playwright/test';
import type { Readable } from 'svelte/store';
import type { Chart, ChartState, SavedChart } from '../../src/index.ts';
import type { AttachedChart } from '../../src/svelte.ts';
import type { SettingsApi, VolumeSettings } from '../../src/volume.ts';
import { SERVER_HTML } from '../helpers/svelte-html.ts';
import { countFrames, nextFrame, noWebGl } from './chart-setup.ts';
import { button, testContent } from './wrapper-content.ts';
import { testLife } from './wrapper-life.ts';
import { testModules } from './wrapper-modules.ts';
import { testOptions } from './wrapper-options.ts';
import { testSaved } from './wrapper-saved.ts';
import { calls, expectLive, test } from './wrapper-setup.ts';
import type { Content } from '../../src/controls/content.ts';
import type { ModuleEntry } from '../../src/module-types.ts';

declare global {
  interface Window {
    /** What Own.svelte exports. */
    ownPage: Pick<AttachedChart, 'chart'> & {
      readonly snapshot: Readable<ChartState | null>;
      readonly counts: { asked: number; states: number };
      readonly safe: Content;
      readonly seen: string[];
      readonly saves: SavedChart[];
      change(options: { symbol?: string; timezone?: string; modules?: ModuleEntry[] }): void;
      count(): void;
      show(element: number): void;
      heard(): (string | undefined)[];
    };
    old: Chart;
  }
}

async function open(page: Page): Promise<void> {
  await page.goto('/test/browser/svelte.html');
  await page.waitForFunction(() => window.svelte);
}

testOptions(open);
testModules(open);
testLife(open);
testSaved(open);
testContent(open, { logsCaught: false });

/** Own.svelte in window.ownPage, and as much of window.app as the tests of all wrappers need. `how` is `hydrate` for the HTML of a server. */
async function mountOwn(page: Page, { html = '', missing = false } = {}): Promise<void> {
  await open(page);
  await page.evaluate(
    ({ html, missing }) => {
      const { svelte, harness } = window;
      const box = document.body.appendChild(document.createElement('div'));
      box.innerHTML = html;
      for (const each of box.querySelectorAll('div')) each.dataset.server = '';
      const datafeed = svelte.feed();
      const getBars = datafeed.getBars.bind(datafeed);
      // For every symbol, and nothing older.
      datafeed.getBars = (request, signal) => {
        datafeed.pages = request.before === undefined ? [harness.generateBars(120, { step: 86_400_000 })] : [];
        return getBars(request, signal);
      };
      window.studies = [harness.study('kept')];
      const load = () => Promise.reject(new Error('404'));
      const modules = [...svelte.look(), ...window.studies, harness.volume(), ...(missing ? [load] : [])];
      const props = { datafeed, modules, style: 'width: 800px; height: 500px;' };
      window.ownPage = (html ? svelte.hydrate : svelte.render)(svelte.Own, {
        target: box,
        props,
      }) as unknown as Window['ownPage'];
      svelte.flushSync();
      Object.assign(window, {
        app: {
          feed: datafeed,
          box,
          ref: {
            get current() {
              return svelte.get(window.ownPage.chart);
            },
          },
        },
      });
    },
    { html, missing },
  );
}

const charts = (page: Page) => page.locator('[role=group][aria-roledescription]');
const resolved = async (page: Page) => (await calls(page)).filter((call) => call.startsWith('resolve'));

test('getOptions runs only for what it has read: not for other state, a price, a status or an error', async ({
  page,
}) => {
  await countFrames(page);
  await mountOwn(page, { missing: true });
  await expectLive(page);
  await expect(page.locator('p')).toHaveText('0 ready true module-failed 0');
  await nextFrame(page);
  const read = () => page.evaluate(() => ({ ...window.ownPage.counts, frames: window.frameRequests }));
  const [before, requests] = [await read(), await calls(page)];
  expect(before.asked).toBe(2); // once for the chart, and once to see what it reads
  await page.evaluate(() => {
    for (let i = 0; i < 1000; i++) {
      window.ownPage.count();
      window.svelte.flushSync();
    }
  });
  await expect(page.locator('p')).toHaveText('1000 ready true module-failed 0');
  expect(await read()).toEqual(before);
  expect(await calls(page)).toEqual(requests);
  await page.evaluate(() => {
    const last = window.harness.generateBars(120, { step: 86_400_000 }).at(-1)!;
    for (let i = 1; i <= 1000; i++)
      window.app.feed.emit({ ...last, close: last.close + i / 100, high: last.high + i / 100 });
  });
  await nextFrame(page);
  const { frames: _, ...counts } = before;
  expect(await read()).toMatchObject(counts);
});

test('$state around the datafeed and the modules: a new symbol is one load, and no module is attached again', async ({
  page,
}) => {
  await mountOwn(page);
  await expectLive(page);
  await charts(page).evaluate((element) => void (element.dataset.kept = ''));
  await page.evaluate(() => (window.ownPage.change({ symbol: 'MSFT' }), window.svelte.flushSync()));
  await expect(page.locator('p')).toHaveText('0 ready true');
  await expectLive(page);
  expect(await resolved(page)).toEqual(['resolve AAPL', 'resolve MSFT']);
  await expect(page.locator('[role=group][data-kept]')).toHaveCount(1);
  expect(await page.evaluate(() => window.studies.map(({ seen }) => [seen.attached, seen.cleaned]))).toEqual([[1, 0]]);
  // Its api is that of the chart, and changes what is drawn.
  const height = await page.evaluate(() => {
    const { volume } = window.app.ref.current!.modules as unknown as { volume: SettingsApi<VolumeSettings> };
    volume.set({ height: 0.5 });
    return volume.now.height;
  });
  expect(height).toBe(0.5);
});

test('an option that the chart refuses is thrown, and the next good one counts', async ({ page }) => {
  await mountOwn(page);
  await expectLive(page);
  const result = await page.evaluate(() => {
    const { ownPage: own, svelte } = window;
    const said: string[] = [];
    for (const change of [{ symbol: 'MSFT', timezone: 'Mars/Deimos' }, { timezone: 'Asia/Tokyo' }]) {
      try {
        own.change(change);
        svelte.flushSync();
      } catch (error) {
        said.push((error as Error).name);
      }
      const { symbol, timezone } = svelte.get(own.snapshot)!;
      said.push(`${symbol} ${timezone}`);
    }
    return said;
  });
  expect(result).toEqual(['RangeError', 'AAPL Etc/UTC', 'MSFT Asia/Tokyo']);
});

test('an element that fades out while the next one is there: the stores have the chart of the new one', async ({
  page,
}) => {
  await mountOwn(page);
  await expectLive(page);
  await charts(page).evaluate((element) => void (element.dataset.old = ''));
  await page.evaluate(() => {
    window.fade = 60_000;
    window.ownPage.show(1);
    window.svelte.flushSync();
  });
  await expect(charts(page)).toHaveCount(2);
  await expectLive(page);
  // WebKit begins the fade itself only after one that waits for its delay.
  const finish = () => page.evaluate(() => document.getAnimations().forEach((each) => each.finish()));
  await expect.poll(() => finish().then(() => charts(page).count())).toBe(1);
  await expect(page.locator('[data-old]')).toHaveCount(0);
  await expectLive(page);
  expect(await page.evaluate(() => window.svelte.get(window.ownPage.snapshot)!.symbol)).toBe('AAPL');
  const ends = (await calls(page)).filter((call) => /subscribe/.test(call)).sort();
  expect(ends).toEqual(['subscribe', 'subscribe', 'unsubscribe']);
});

test('two elements while one fades out: the page hears of the newest only, and again of the one before when that comes back', async ({
  page,
}) => {
  await mountOwn(page);
  await expectLive(page);
  await nextFrame(page);
  const show = (element: number, symbol: string) =>
    page.evaluate(
      ({ element, symbol }) => {
        window.ownPage.change({ symbol });
        window.ownPage.show(element);
        window.svelte.flushSync();
      },
      { element, symbol },
    );
  const heard = () => page.evaluate(() => window.ownPage.heard());
  /** The old chart has something to tell. */
  const move = async (symbol: string) => {
    await page.evaluate((symbol) => window.old.update({ symbol }), symbol);
    await expect.poll(() => page.evaluate(() => window.old.state.live)).toBe(true);
    await nextFrame(page);
  };
  expect(await heard()).toEqual(['AAPL', 'AAPL']);
  await page.evaluate(() => Object.assign(window, { fade: 60_000, old: window.app.ref.current }));
  await show(1, 'MSFT');
  await expect(charts(page)).toHaveCount(2);
  await expectLive(page);
  await expect.poll(heard).toEqual(['MSFT', 'MSFT']);
  await move('GOOG');
  expect(await heard()).toEqual(['MSFT', 'MSFT']);
  // What a trader has set is not lost.
  await page.evaluate(() =>
    (window.old.modules as unknown as { volume: SettingsApi<VolumeSettings> }).volume.set({ height: 0.5 }),
  );
  expect(await page.evaluate(() => window.ownPage.saves)).toEqual([{ layout: { volume: { height: 0.5 } } }]);

  await show(0, 'AAPL');
  const finish = () => page.evaluate(() => document.getAnimations().forEach((each) => each.finish()));
  await expect.poll(() => finish().then(() => charts(page).count())).toBe(1);
  expect(await page.evaluate(() => window.app.ref.current === window.old)).toBe(true);
  expect(await page.evaluate(() => window.svelte.get(window.ownPage.snapshot)!.symbol)).toBe(
    await page.evaluate(() => window.old.state.symbol),
  );
  // A price strip has its price again at once, and not that of the element that is gone.
  await expect.poll(async () => (await heard())[1]).toBe('GOOG');
  await move('IBM');
  expect(await heard()).toEqual(['IBM', 'IBM']);
});

test('a subscriber that throws at the first chart: no chart and no subscription stays', async ({ page }) => {
  await open(page);
  const result = await page.evaluate(async () => {
    const { svelte } = window;
    const [datafeed, target] = [svelte.feed(), document.body.appendChild(document.createElement('div'))];
    const own = svelte.render(svelte.Whole, {
      target,
      props: { datafeed, modules: [], style: 'height: 400px' },
    }) as unknown as Pick<AttachedChart, 'chart'>;
    own.chart.subscribe((chart) => {
      if (chart) throw new Error('a subscriber');
    });
    let said = '';
    try {
      svelte.flushSync();
    } catch (error) {
      said = (error as Error).message.split('\n')[0]!; // Svelte adds where it was
    }
    await new Promise((resolve) => setTimeout(resolve, 50));
    return {
      said,
      charts: target.querySelectorAll('[role=group]').length,
      isAborted: datafeed.signals.map(({ aborted }) => aborted),
    };
  });
  expect(result).toEqual({ said: 'a subscriber', charts: 0, isAborted: [true] });
});

test('one $state as the options: the chart gets what is changed in it, and a list that grows', async ({ page }) => {
  await open(page);
  const symbol = await page.evaluate(() => {
    const { svelte, harness } = window;
    window.studies = ['first', 'second'].map((name) => harness.study(name));
    const target = document.body.appendChild(document.createElement('div'));
    const props = { datafeed: svelte.feed(), modules: window.studies.slice(0, 1), style: 'height: 400px' };
    const own = svelte.render(svelte.Whole, { target, props }) as unknown as Pick<AttachedChart, 'chart'> & {
      options: { symbol: string; modules: ModuleEntry[] };
    };
    svelte.flushSync();
    own.options.symbol = 'MSFT';
    own.options.modules.push(window.studies[1]!);
    svelte.flushSync();
    return svelte.get(own.chart)!.state.symbol;
  });
  expect(symbol).toBe('MSFT');
  expect(await page.evaluate(() => window.studies.map(({ seen }) => [seen.attached, seen.cleaned]))).toEqual([
    [1, 0],
    [1, 0],
  ]);
});

test('the chart is there in onMount, and gone when the page has left', async ({ page }) => {
  await mountOwn(page);
  await expectLive(page);
  await page.evaluate(() => window.svelte.unmount(window.ownPage));
  expect(await page.evaluate(() => window.ownPage.seen)).toEqual(['mounted AAPL', 'gone undefined']);
  expect(await page.evaluate(() => [window.app.ref.current, window.app.box.innerHTML])).toEqual([null, '']);
});

test('without WebGL2 the state says so from the start, and nothing is asked for', async ({ page }) => {
  await noWebGl(page);
  await mountOwn(page);
  await expect(page.locator('p')).toContainText('0 failed');
  expect(await calls(page)).toEqual([]);
  expect(await page.evaluate(() => window.app.ref.current !== null)).toBe(true);
});

test('what a server has rendered is taken over: no mismatch, one chart, one load', async ({ page }) => {
  // `test` fails for the warning of a mismatch.
  await mountOwn(page, { html: SERVER_HTML });
  await expectLive(page);
  await expect(page.locator('[data-server] > [role=group]')).toHaveCount(1);
  expect(await resolved(page)).toEqual(['resolve AAPL']);
});

test('an error after the first rendering: with a boundary around the component the panel says so, and can be tried again', async ({
  page,
}) => {
  await mountOwn(page);
  await expectLive(page);
  await page.evaluate(() => {
    const { harness, ownPage: own, svelte } = window;
    own.change({
      modules: [...svelte.look(), harness.customPanel({ name: 'news', title: 'News', content: own.safe })],
    });
    svelte.flushSync();
  });
  await button(page, 'News').click();
  const panel = page.getByRole('region', { name: 'News' });
  await panel.getByRole('button', { name: 'count 0' }).click();
  await expect(panel.getByRole('alert')).toContainText('Could not be shown');
  await expect(page.locator('p')).toContainText('module-error');
  await panel.getByRole('button', { name: 'Retry' }).click();
  await expect(panel.getByRole('button', { name: 'count 0' })).toBeVisible();
  await expect(charts(page)).toHaveCount(1);
});
