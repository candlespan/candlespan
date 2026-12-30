import { expect, test, type Page } from '@playwright/test';
import {
  colored,
  countFrames,
  expectCandles,
  firstHistory,
  mount,
  mountReporting,
  nextFrame,
  noWebGl,
  open,
  recordTexts,
  reported,
} from './chart-setup.ts';

/** The feed answers with info of the requested symbol, so info of another one shows. */
async function answerBySymbol(page: Page): Promise<void> {
  await page.evaluate(() => {
    const { feed } = window.chart;
    feed.resolveSymbol = (symbol) => {
      feed.calls.push(`resolve ${symbol}`);
      return Promise.resolve({ ...feed.info, id: symbol, name: symbol });
    };
  });
}

const calls = (page: Page) => page.evaluate(() => window.chart.feed.calls);

test('symbol and interval in one update load once', async ({ page }) => {
  await mount(page);
  await expectCandles(page);
  const before = (await calls(page)).length;
  await page.evaluate(() => window.chart.chart.update({ symbol: 'MSFT', interval: '1h' }));
  await nextFrame(page);
  const added = (await calls(page)).slice(before);
  expect(added.filter((call) => call.startsWith('resolve'))).toEqual(['resolve MSFT']);
  expect(added.filter((call) => call.startsWith('bars'))).toEqual(['bars latest']);
  await expect(page.locator('[data-part=legend]')).toContainText('· 1h');
});

test('a new datafeed loads from it', async ({ page }) => {
  await mount(page);
  await expectCandles(page);
  const before = await calls(page);
  const result = await page.evaluate(async () => {
    const next = new window.harness.FakeDatafeed();
    next.pages = [window.harness.generateBars(10, { step: 86_400_000 })];
    window.chart.chart.update({ datafeed: next });
    await new Promise((resolve) => setTimeout(resolve, 100));
    return { next: next.calls.slice(0, 3), old: window.chart.feed.calls };
  });
  expect(result.next).toEqual(['resolve AAPL', 'bars latest', 'subscribe']);
  expect(result.old).toEqual([...before, 'unsubscribe']);
});

test('theme, locale and timezone repaint without a request', async ({ page }) => {
  await recordTexts(page);
  await mount(page, { step: 3_600_000, chart: { interval: '1h' } });
  await expectCandles(page);
  await nextFrame(page);
  const before = await calls(page);
  const dayLabel = () =>
    page.evaluate(
      () =>
        (window as unknown as { texts: { text: string; x: number }[] }).texts.filter((t) => t.text === '5').at(-1)!.x,
    );
  const x = await dayLabel();
  await page.evaluate(() => window.chart.setLook({ theme: { ...window.harness.colors, up: '#ffff00' } }));
  await expect.poll(() => colored(page, '#ffff00')).toBeGreaterThan(0);
  await page.evaluate(() => window.chart.setLook({ locale: 'de-DE' }));
  await expect(page.locator('[data-part=legend]')).toContainText(/Close\s\d+,\d\d/);
  await page.evaluate(() => window.chart.chart.update({ timezone: 'Asia/Tokyo' }));
  await nextFrame(page);
  expect(await dayLabel()).not.toBe(x);
  expect(await calls(page)).toEqual(before);
});

test('onChange: symbol change, then ready', async ({ page }) => {
  await mountReporting(page);
  await expectCandles(page);
  await answerBySymbol(page);
  await page.evaluate(() => {
    window.states = [];
    window.chart.feed.pages.push(window.harness.generateBars(120, { step: 86_400_000 }));
    window.chart.chart.update({ symbol: 'MSFT' });
  });
  await expect.poll(() => page.evaluate(() => window.states.length)).toBe(2);
  const states = await page.evaluate(() => window.states);
  expect(states[0]).toMatchObject({ symbol: 'MSFT', interval: '1D', info: null, status: 'loading', live: false });
  expect(states[1]).toMatchObject({
    symbol: 'MSFT',
    status: 'ready',
    live: true,
    info: { id: 'MSFT', name: 'MSFT' },
    theme: { up: '#00ff00' },
    language: { locale: 'en-US' },
  });
});

test('onChange is not called for createChart itself, nor for a live bar', async ({ page }) => {
  await open(page);
  const atReturn = await page.evaluate(() => {
    window.states = [];
    window.chart = window.harness.mount({ chart: { onChange: (state) => window.states.push(state) } });
    return window.states.length;
  });
  expect(atReturn).toBe(0);
  await expectCandles(page);
  await page.evaluate(() => {
    const last = window.harness.generateBars(120, { step: 86_400_000 }).at(-1)!;
    window.chart.feed.emit(last);
    window.chart.feed.emit({ ...last, close: last.close + 1, high: last.high + 1 });
  });
  await nextFrame(page);
  expect(await page.evaluate(() => window.states.map((state) => state.status))).toEqual(['ready']);
});

test('an onChange that throws does not stop the chart', async ({ page }) => {
  await open(page);
  await page.evaluate(() => {
    window.chart = window.harness.mount({
      chart: {
        onChange: () => {
          throw new Error('host bug');
        },
      },
    });
  });
  await expectCandles(page);
  await page.evaluate(() => {
    window.chart.feed.pages.push(window.harness.generateBars(120, { step: 86_400_000 }));
    window.chart.chart.update({ symbol: 'MSFT' });
  });
  await expectCandles(page);
  await expect.poll(() => calls(page)).toContain('resolve MSFT');
  await expect(page.locator('[data-part=message] > div')).toHaveText('');
});

test('onChange may call update or destroy', async ({ page }) => {
  const errors: string[] = [];
  page.on('pageerror', (error) => errors.push(error.message));
  page.on('console', (message) => message.type() === 'error' && errors.push(message.text()));
  await open(page);
  await page.evaluate(() => {
    window.states = [];
    window.chart = window.harness.mount({
      chart: {
        onChange: (state) => {
          window.states.push(state);
          if (state.symbol === 'MSFT') window.chart.chart.update({ symbol: 'TSLA' });
          if (state.symbol === 'GONE') window.chart.chart.destroy();
        },
      },
    });
  });
  await expectCandles(page);
  await page.evaluate(() => {
    window.states = [];
    window.chart.feed.pages.push(window.harness.generateBars(120, { step: 86_400_000 }));
    window.chart.chart.update({ symbol: 'MSFT' });
  });
  await expect
    .poll(() => page.evaluate(() => window.states.map((s) => `${s.symbol} ${s.status}`)))
    .toEqual(['MSFT loading', 'TSLA loading', 'TSLA ready']);
  expect((await calls(page)).filter((call) => call === 'resolve MSFT')).toEqual([]);

  const left = await page.evaluate(async () => {
    window.states = [];
    window.chart.chart.update({ symbol: 'GONE' });
    await new Promise((resolve) => setTimeout(resolve, 100));
    return [window.chart.box.childNodes.length, window.states.length];
  });
  expect(left).toEqual([0, 1]);
  expect(errors).toEqual([]);
});

test('update after destroy does nothing, and on a chart without WebGL it asks for no prices and tells the page once', async ({
  page,
}) => {
  await mountReporting(page);
  await expectCandles(page);
  const destroyed = await page.evaluate(() => {
    const { chart, feed, box } = window.chart;
    chart.destroy();
    window.states = [];
    const before = feed.calls.length;
    chart.update({ symbol: 'MSFT', modules: [window.harness.theme(window.harness.light)] });
    return [feed.calls.length - before, window.states.length, box.childNodes.length];
  });
  expect(destroyed).toEqual([0, 0, 0]);

  await noWebGl(page);
  await mountReporting(page);
  const unavailable = await page.evaluate(async () => {
    const { chart, feed } = window.chart;
    const { dark, light, theme } = window.harness;
    const states = [window.states.length];
    chart.update({ symbol: 'MSFT', modules: [theme(light)] });
    chart.update({ symbol: 'MSFT' });
    const told = window.states.map(({ symbol, status, theme }) => [symbol, status, theme.background]);
    chart.destroy();
    chart.update({ symbol: 'GONE', modules: [theme(dark)] });
    await new Promise((resolve) => setTimeout(resolve, 50));
    return { calls: feed.calls, states: [...states, window.states.length], told, light: light.background };
  });
  expect(unavailable).toMatchObject({ calls: [], states: [0, 1], told: [['MSFT', 'failed', unavailable.light]] });
  await mountReporting(page);
  await expect(page.locator('[data-part=message]')).toContainText('WebGL2 is not available');
});

for (const webgl of [true, false]) {
  const where = webgl ? '' : ', without WebGL2 too';
  const start = async (page: Page) => {
    if (!webgl) await noWebGl(page);
    await mountReporting(page, { bare: true });
    if (webgl) await expect.poll(() => reported(page)).toEqual(['AAPL/AAPL ready live']);
    await nextFrame(page); // The first one asks for older bars, and no test may take that for its own doing.
  };

  test(`update refuses what createChart refuses, and changes nothing${where}`, async ({ page }) => {
    await start(page);
    const { thrown, unchanged } = await page.evaluate(async () => {
      const { chart, feed } = window.chart;
      const { createChart } = window.harness;
      const attempt = (call: () => void) => {
        try {
          call();
          return 'nothing';
        } catch (error) {
          return (error as Error).name;
        }
      };
      const { state } = chart;
      const calls = `${feed.calls}`;
      const bad = [
        { datafeed: null },
        { symbol: null },
        { symbol: undefined },
        { grid: { vertcal: false } },
        { timezone: 'Mars/Base' },
      ];
      const options = { symbol: 'MSFT', interval: '1h', datafeed: feed };
      const thrown = bad.map((each) => [
        attempt(() => chart.update({ ...options, ...each } as never)),
        attempt(() => createChart(document.createElement('div'), { ...options, ...each } as never)),
      ]);
      thrown.push([
        attempt(() => createChart(document.createElement('div'), { interval: '1h', datafeed: feed } as never)),
      ]);
      await new Promise((resolve) => setTimeout(resolve, 50));
      return { thrown, unchanged: chart.state === state && `${feed.calls}` === calls };
    });
    const [type, range] = [
      ['TypeError', 'TypeError'],
      ['RangeError', 'RangeError'],
    ];
    expect(thrown).toEqual([type, type, type, type, range, ['TypeError']]);
    expect(unchanged).toBe(true);
  });

  test(`the state, the name and a new module have the symbol of an update, and nothing changes after destroy${where}`, async ({
    page,
  }) => {
    await start(page);
    const seen = await page.evaluate(() => {
      const { chart, box } = window.chart;
      const module = window.harness.study();
      chart.update({ symbol: 'MSFT', interval: '1h', modules: [module] });
      const { state } = chart;
      const texts = [state, module.seen.states[0]!].map(
        ({ symbol, interval, status }) => `${symbol}, ${interval}, ${status}`,
      );
      const name = box.querySelector('[role=group]')!.getAttribute('aria-label');
      chart.destroy();
      chart.update({ symbol: 'GONE' });
      return { texts, name, kept: chart.state === state };
    });
    const text = `MSFT, 1h, ${webgl ? 'loading' : 'failed'}`;
    expect(seen).toEqual({ texts: [text, text], name: 'MSFT, 1h', kept: true });
  });
}

test('onChange: not live after a disconnect', async ({ page }) => {
  await mountReporting(page);
  await expectCandles(page);
  await page.evaluate(() => window.chart.feed.disconnect());
  expect(await reported(page)).toEqual(['AAPL/AAPL ready live', 'AAPL/AAPL ready -']);
});

test('onChange: failed and empty', async ({ page }) => {
  await mountReporting(page, { unknownSymbol: true });
  await expect.poll(() => reported(page)).toEqual(['AAPL/null failed -']);
  await mountReporting(page, { pages: [[]] });
  await expect.poll(() => reported(page)).toEqual(['AAPL/AAPL empty -']);
});

/** The next unsubscribe changes the symbol or the theme, once. */
async function mountUpdatingOnUnsubscribe(page: Page, symbol?: string): Promise<void> {
  await open(page);
  // In one go with createChart: the subscription must already return this unsubscribe.
  await page.evaluate((symbol) => {
    window.states = [];
    window.chart = window.harness.mount({ chart: { onChange: (state) => window.states.push(state) } });
    let pending = true;
    window.chart.feed.subscribeBars = () => () => {
      if (!pending) return;
      pending = false;
      if (symbol) window.chart.chart.update({ symbol });
      else window.chart.setLook({ theme: 'light' });
    };
  }, symbol);
  await answerBySymbol(page);
  await expect.poll(() => reported(page)).toEqual(['AAPL/AAPL ready live']);
  await page.evaluate(() => {
    window.states = [];
    const next = window.harness.generateBars(120, { step: 86_400_000 });
    window.chart.feed.pages.push(next, next);
    window.chart.chart.update({ symbol: 'MSFT' });
  });
}

test('an update from unsubscribe during a switch reports no old info', async ({ page }) => {
  await mountUpdatingOnUnsubscribe(page);
  await expect.poll(() => reported(page)).toEqual(['MSFT/null loading -', 'MSFT/MSFT ready live']);
});

test('a symbol update from unsubscribe wins over the switch that called it', async ({ page }) => {
  await mountUpdatingOnUnsubscribe(page, 'ZZZ');
  await expect.poll(() => reported(page)).toEqual(['ZZZ/null loading -', 'ZZZ/ZZZ ready live']);
  expect((await calls(page)).filter((call) => call === 'resolve MSFT')).toEqual([]);
  await expect(page.locator('[data-part=legend]')).toContainText('ZZZ');
});

test('a new onChange or onError does not redraw', async ({ page }) => {
  await countFrames(page);
  await mount(page);
  await expectCandles(page);
  const frames = () => page.evaluate(() => (window as unknown as { frameRequests: number }).frameRequests);
  await firstHistory(page);
  const before = await frames();
  await page.evaluate(() => window.chart.chart.update({ onChange: () => {}, onError: () => {} }));
  await nextFrame(page);
  // nextFrame itself asks for two.
  expect(await frames()).toBe(before + 2);
});
