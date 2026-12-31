// What a trader sets in real tabs: pages of one browser share localStorage, and each has a sessionStorage of its own.
import { expect, test, type BrowserContext, type Page } from '@playwright/test';
import type { IndicatorsApi } from '../../src/indicators.ts';
import type { ModuleEntry } from '../../src/module-types.ts';
import type { Chart, ChartError } from '../../src/types.ts';
import type { SettingsApi, VolumeSettings } from '../../src/volume.ts';
import { open } from './chart-setup.ts';
import { button } from './indicators-setup.ts';

interface Tab {
  chart: Chart<ModuleEntry>;
  volume: SettingsApi<VolumeSettings>;
  indicators: IndicatorsApi;
  errors: ChartError['code'][];
}

declare global {
  interface Window {
    tab: Tab;
  }
}

/** A chart of `user` in window.tab, as a page makes one: with what is stored, or else AAPL with SMA and RSI. */
async function visit(page: Page, user = 'ann'): Promise<Page> {
  await open(page);
  await page.evaluate((user) => {
    const { harness } = window;
    const { sma, rsi, macd } = harness;
    const mine = harness.localSaved(user, 'main');
    const { symbol, interval, barWidth } = mine.last ?? { symbol: 'AAPL', interval: '1D' as const };
    const errors: ChartError['code'][] = [];
    const modules = [
      harness.volume(),
      harness.indicators({ available: [sma, rsi, macd], initial: [{ id: 'sma' }, { id: 'rsi' }] }),
      harness.language({ locale: 'en-US' }),
    ];
    const chart = {
      symbol,
      interval,
      barWidth,
      modules,
      saved: mine.saved,
      onSave: mine.save,
      onChange: mine.moved,
      onError: ({ code }: ChartError) => void errors.push(code),
    };
    window.chart = harness.mount({ bare: true, chart });
    const own = window.chart.chart as unknown as Chart<ModuleEntry>;
    window.tab = { chart: own, errors, ...(own.modules as unknown as Pick<Tab, 'volume' | 'indicators'>) };
  }, user);
  return page;
}

const visitAnew = async (context: BrowserContext, user?: string) => visit(await context.newPage(), user);

const now = (page: Page) =>
  page.evaluate(() => ({
    height: window.tab.volume.now.height,
    ids: window.tab.indicators.active.map(({ id }) => id).join(),
  }));
const place = (page: Page) =>
  page.evaluate(() => [
    window.tab.chart.state.symbol,
    window.tab.chart.state.interval,
    window.tab.chart.state.barWidth,
  ]);

test('two tabs change different things, and a third one has all of it', async ({ page, context }) => {
  const [a, b] = [await visit(page), await visitAnew(context)];
  await a.evaluate(() => window.tab.indicators.remove(window.tab.indicators.active[1]!));
  // Chromium tells the other tabs a few milliseconds later, sooner than a trader can press there.
  await expect.poll(() => b.evaluate(() => localStorage.getItem('candlespan/ann/chart/main') ?? '')).toContain('sma');
  await b.evaluate(() => {
    window.tab.volume.set({ height: 0.4 });
    window.tab.indicators.add({ id: 'macd' });
  });
  expect(await now(await visitAnew(context))).toEqual({ height: 0.4, ids: 'sma,macd' });
});

test('a tab is closed right after a press', async ({ page, context }) => {
  test.slow(); // it opens twenty pages
  for (let i = 0; i < 10; i++) {
    const tab = await visitAnew(context, `u${i}`);
    // The press and the end of the page in one step.
    await button(tab, 'Remove RSI 14')
      .evaluate((each: HTMLElement) => {
        each.click();
        window.close();
      })
      .catch(() => {});
    await tab.close();
    expect((await now(await visit(page, `u${i}`))).ids).toBe('sma');
  }
});

test('a full disk: the page hears of it and the chart goes on. With room again everything is stored', async ({
  page,
  context,
}) => {
  await visit(page);
  const seen = await page.evaluate(() => {
    // Smaller and smaller pieces, until not one letter fits.
    for (let size = 2 ** 23, i = 0; size >= 1; size = Math.floor(size / 2)) {
      try {
        while (true) {
          localStorage.setItem(`other-${i++}`, 'x'.repeat(size));
        }
      } catch {
        // The next size.
      }
    }
    window.tab.indicators.add({ id: 'macd' });
    return [window.tab.errors, window.tab.indicators.active.length];
  });
  expect(seen).toEqual([['save-failed'], 3]);
  await page.evaluate(() => {
    for (const key of Object.keys(localStorage)) {
      if (key.startsWith('other-')) {
        localStorage.removeItem(key);
      }
    }
    window.tab.volume.set({ height: 0.4 });
  });
  expect(await now(await visitAnew(context))).toEqual({ height: 0.4, ids: 'sma,rsi,macd' });
});

test('a closed storage: the chart is ready, and each change that is not stored is told once', async ({ page }) => {
  await page.addInitScript(() => {
    const get = () => {
      throw new DOMException('denied', 'SecurityError');
    };
    for (const name of ['localStorage', 'sessionStorage']) {
      Object.defineProperty(window, name, { get });
    }
  });
  await visit(page);
  await expect.poll(() => page.evaluate(() => window.tab.chart.state.status)).toBe('ready');
  await page.evaluate(() => {
    window.tab.volume.set({ height: 0.4 });
    window.tab.volume.set({ height: 0.5 });
  });
  expect(await now(page)).toEqual({ height: 0.5, ids: 'sma,rsi' });
  expect(await page.evaluate(() => window.tab.errors)).toEqual(['save-failed', 'save-failed']);
});

test('a reload has the symbol, the interval and the zoom of this tab, a new tab those of the last one', async ({
  page,
  context,
}) => {
  const [a, b] = [await visit(page), await visitAnew(context)];
  const go = (tab: Page, symbol: string, barWidth: number) =>
    tab.evaluate(([symbol, barWidth]) => window.tab.chart.update({ symbol, interval: '1h', view: { barWidth } }), [
      symbol,
      barWidth,
    ] as const);
  await go(a, 'MSFT', 20);
  await go(b, 'TSLA', 12);
  await a.reload();
  expect(await place(await visit(a))).toEqual(['MSFT', '1h', 20]);
  // The reload has told where this tab is, so that is the last one now.
  await go(b, 'NVDA', 14);
  expect(await place(await visitAnew(context))).toEqual(['NVDA', '1h', 14]);
});

test('removeLocalData takes all of one trader and nothing of another one', async ({ page }) => {
  for (const user of ['ann', 'bob']) {
    await visit(page, user);
    await page.evaluate(() => window.tab.volume.set({ height: 0.4 }));
  }
  const keys = () => page.evaluate(() => [localStorage, sessionStorage].map((storage) => Object.keys(storage).sort()));
  const before = await keys();
  expect(before.flat().some((key) => key.startsWith('candlespan/ann/'))).toBe(true);
  await page.evaluate(() => window.harness.removeLocalData('ann'));
  expect(await keys()).toEqual(before.map((each) => each.filter((key) => !key.startsWith('candlespan/ann/'))));
  expect((await keys())[0]).toContain('candlespan/bob/chart/main');
});
