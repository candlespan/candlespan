// What older versions have stored in a browser still opens. It stays there for years, and nobody sees that it was lost until a trader asks.
import { readFileSync, writeFileSync } from 'node:fs';
import { expect, test, type Page } from '@playwright/test';
import type { AlertsApi } from '../../src/alerts.ts';
import type { ChartTypeApi } from '../../src/chart-types.ts';
import type { CompareApi } from '../../src/compare.ts';
import type { DrawingsApi } from '../../src/drawings.ts';
import type { LayoutStore } from '../../src/layouts.ts';
import type { PriceScaleApi } from '../../src/scales.ts';
import type { ManyFeed } from '../helpers/others.ts';
import { nextFrame, open } from './chart-setup.ts';
import type { ApiWithSets } from './indicator-sets-setup.ts';
import { errors } from './modules-setup.ts';

type Api = Record<'volume' | 'chartSettings' | 'intervalMenu', { set(now: object): void }> & {
  chartType: ChartTypeApi;
  priceScale: PriceScaleApi;
  alerts: AlertsApi;
  compare: CompareApi;
  drawings: Omit<DrawingsApi, 'add'> & { add(drawing: object): unknown };
  indicators: ApiWithSets;
};

/** Ann has one chart with `localSaved`, and Bob has layouts. */
type Trader = 'ann' | 'bob';

interface Sample {
  local: Record<string, string>;
  /** Of each database: key and value. */
  rows: Record<string, [readonly string[], unknown][]>;
  /** What each trader had on the chart then. */
  seen: Record<Trader, Record<string, unknown>>;
}

declare global {
  interface Window {
    layoutsOfBob: LayoutStore | undefined;
  }
}

/** Never change one. A version that stores something new gets a file of its own, see `WRITE_SAMPLE` below. */
const SAMPLES = ['0.1.6'];
const fileOf = (version: string) => new URL(`../stored/browser-${version}.json`, import.meta.url);

/** The chart of this trader, as the page makes it on every visit. */
async function visit(page: Page, trader: Trader): Promise<void> {
  await open(page);
  await page.evaluate((trader) => {
    const { harness } = window;
    const { bars, candles, chartType, line } = harness.chartTypes;
    const feed = new harness.ManyFeed();
    feed.has(
      'ACME',
      '1D',
      Array.from({ length: 200 }, (_, i) => 100 + 10 * Math.sin(i / 9)),
    );
    feed.has(
      'SPX',
      '1D',
      Array.from({ length: 200 }, (_, i) => 50 + 3 * Math.cos(i / 7)),
    );
    const mine = harness.localSaved(trader, 'main');
    const store = trader === 'bob' ? harness.layoutStore({ here: harness.localLayouts(trader) }) : undefined;
    window.layoutsOfBob = store;
    const last = store ? store.last('main') : mine.last;
    window.chart = harness.mount({
      width: 1000,
      height: 600,
      chart: {
        ...(last ?? { symbol: 'ACME', interval: '1D' }),
        ...(!store && { saved: mine.saved, onSave: mine.save, onChange: mine.moved }),
        datafeed: feed,
        modules: [
          harness.volume(),
          chartType({ available: [candles, bars, line] }),
          harness.scales.priceScale(),
          harness.chartSettings(),
          harness.intervalMenu(),
          harness.compare(),
          harness.indicators({
            available: [harness.sma, harness.ema, harness.rsi, harness.macd],
            sets: harness.indicatorSets({ user: trader }),
          }),
          harness.drawings({ available: harness.drawingTools }),
          harness.alerts({ source: harness.localAlerts({ user: trader, feed: 'demo' }) }),
          ...(store ? [harness.layouts({ store, chart: 'main' })] : []),
        ],
      },
    }) as unknown as typeof window.chart;
    window.feed = feed as ManyFeed;
  }, trader);
  await expect.poll(() => page.evaluate(() => window.chart.chart.state.live)).toBe(true);
  await nextFrame(page);
  await expect
    .poll(() =>
      page.evaluate(() => {
        const { alerts, indicators } = window.chart.chart.modules as unknown as Api;
        return [alerts.now.status, indicators.sets.now.loading];
      }),
    )
    .toEqual(['ready', false]);
}

/** All that the trader has now. */
const seen = (page: Page) =>
  page.evaluate(() => {
    const { chart } = window.chart;
    const { alerts, compare, drawings, indicators } = chart.modules as unknown as Api;
    const { symbol, interval } = chart.state;
    const store = window.layoutsOfBob;
    return JSON.parse(
      JSON.stringify({
        symbol,
        interval,
        saved: chart.saved,
        alerts: alerts.now.all,
        compared: compare.active,
        drawings: drawings.now.drawings,
        indicators: indicators.active.map(({ id, inputs }) => ({ id, inputs })),
        sets: indicators.sets.now,
        layouts: store && { open: store.state.open, all: store.state.layouts },
      }),
    ) as Record<string, unknown>;
  });

for (const version of SAMPLES) {
  for (const trader of ['ann', 'bob'] as const) {
    test(`${trader} has all that ${version} has stored, and goes on with it`, async ({ page }) => {
      const sample = JSON.parse(readFileSync(fileOf(version), 'utf8')) as Sample;
      await open(page);
      await page.evaluate(async ({ local, rows }) => {
        for (const [key, text] of Object.entries(local)) {
          localStorage.setItem(key, text);
        }
        for (const [name, all] of Object.entries(rows)) {
          await new Promise<void>((resolve, reject) => {
            const request = indexedDB.open(name, 1);
            request.onupgradeneeded = () => {
              const store = request.result.createObjectStore('rows');
              all.forEach(([key, value]) => store.put(value, [...key]));
            };
            request.onerror = () => reject(request.error);
            request.onsuccess = () => {
              request.result.close();
              resolve();
            };
          });
        }
      }, sample);
      await visit(page, trader);
      expect(await seen(page)).toMatchObject(sample.seen[trader]);
      expect(await errors(page)).toEqual([]);

      // The next change is stored with all the rest.
      const change = { volume: { height: 0.3 } };
      await page.evaluate(({ volume }) => (window.chart.chart.modules as unknown as Api).volume.set(volume), change);
      const before = await seen(page);
      await visit(page, trader);
      const after = await seen(page);
      expect(after.saved).toEqual(before.saved);
      expect(after.saved).toMatchObject({ layout: change });
      expect(after.drawings).toEqual(before.drawings);
      expect(await errors(page)).toEqual([]);
    });
  }
}

/** All settings that a trader can make, each other than it is by default. */
const setAll = (page: Page) =>
  page.evaluate(async () => {
    const { chart } = window.chart;
    const api = chart.modules as unknown as Api;
    const { drawingTools } = window.harness;
    const time = (back: number) => Date.UTC(2026, 5, 1) - back * 86_400_000;
    api.volume.set({ pane: 'main', color: 'direction', height: 0.4, opacity: 0.8 });
    api.chartSettings.set({ upOnDark: '#11aa55', grid: false, timezone: 'Asia/Tokyo' });
    api.intervalMenu.set({ favorites: [{ key: '1h' }, { key: '1D' }] });
    api.chartType.use('line');
    api.priceScale.use({ scale: 'logarithmic' });
    api.compare.add({ symbol: 'SPX', color: '#ff8800', pane: 'own' });
    const sma = api.indicators.add({ id: 'sma', inputs: { length: 50, color: '#ff8800' } });
    api.indicators.add({ id: 'rsi', inputs: { length: 7 } });
    api.indicators.change(sma, { hidden: true });
    await api.indicators.sets.setDefault(await api.indicators.sets.save('Swing'));
    drawingTools.forEach(({ id, points }, i) =>
      api.drawings.add({
        tool: id,
        points: Array.from({ length: points as number }, (_, n) => ({
          time: time(60 - 5 * n),
          price: 95 + n + i / 10,
        })),
      }),
    );
    const [first, second, third] = api.drawings.now.drawings.map(({ drawing }) => drawing);
    api.drawings.change(first!, { locked: true, from: '1h', upTo: '1D' });
    api.drawings.change(second!, { hidden: true });
    api.drawings.useAsDefault(third!);
    await api.alerts.add({ symbolId: 'ACME', price: 130, when: 'up', text: 'Sell half' });
    await api.alerts.add({ symbolId: 'ACME', price: 90, when: 'down', paused: true });
    await api.alerts.add({ symbolId: 'ACME', price: 120 });
  });

// Run once with the source of a release, and add its version to the list above: WRITE_SAMPLE=0.1.6 npm run test:browser -- stored-by-older.spec.ts --project=chromium
if (process.env.WRITE_SAMPLE) {
  test('a sample is written', async ({ page }) => {
    const ofThen = {} as Sample['seen'];
    for (const trader of ['ann', 'bob'] as const) {
      await visit(page, trader);
      await setAll(page);
      await page.evaluate(() => window.feed.price('ACME', '1D', 121));
      await expect
        .poll(() =>
          page.evaluate(() =>
            (window.chart.chart.modules as unknown as Api).alerts.now.all.map(({ fired }) => fired?.price ?? null),
          ),
        )
        .toContain(121);
      if (trader === 'bob') {
        await page.evaluate(() => {
          const store = window.layoutsOfBob!;
          const swing = store.state.open!;
          store.rename(swing, 'Swing');
          store.setAlways(swing, 'ACME');
          store.create('Scalping');
          (window.chart.chart.modules as unknown as Api).volume.set({ height: 0.2 });
        });
        await page.waitForTimeout(1000);
      }
      await visit(page, trader);
      ofThen[trader] = await seen(page);
    }
    const stored = await page.evaluate(async () => {
      const rows: Record<string, [readonly string[], unknown][]> = {};
      const answer = <T>(request: IDBRequest<T>) =>
        new Promise<T>((resolve, reject) => {
          request.onsuccess = () => resolve(request.result);
          request.onerror = () => reject(request.error);
        });
      for (const { name } of await indexedDB.databases()) {
        const database = await answer(indexedDB.open(name!));
        const store = database.transaction('rows').objectStore('rows');
        const [keys, values] = await Promise.all([answer(store.getAllKeys()), answer(store.getAll())]);
        rows[name!] = keys.map((key, i) => [key as string[], values[i]]);
        database.close();
      }
      return { local: { ...localStorage }, rows };
    });
    writeFileSync(fileOf(process.env.WRITE_SAMPLE!), `${JSON.stringify({ ...stored, seen: ofThen })}\n`);
  });
}
