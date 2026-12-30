// What the chart says about its modules whatever else it shows, and the scope that ends with the symbol.
import { expect, test, type Page } from '@playwright/test';
import type { ChartModule, ModuleChart, Owner } from '../../src/module-types.ts';
import { expectCandles, mount, nextFrame, noWebGl, open } from './chart-setup.ts';
import { rows } from './modules-setup.ts';

declare global {
  interface Window {
    says: ModuleChart; // of a module that only says something
    arrive(): void; // the code of the entry that loads
    log: string[];
    listening(name: string): ChartModule; // writes down in `log` what it hears
  }
}

const WITHOUT_WEBGL = 'without WebGL2';
const situations = [
  'with bars',
  'legend: false',
  'no bars',
  'the symbol does not exist',
  'while it loads',
  'after a draw failure',
  WITHOUT_WEBGL,
] as const;

/** A chart with an entry that fails, a module with a notice and an entry that loads. */
async function mountMessages(page: Page, situation: (typeof situations)[number], width = 800): Promise<void> {
  if (situation === WITHOUT_WEBGL) {
    await noWebGl(page);
  }
  await open(page);
  await page.evaluate(
    ({ situation, width }) => {
      const modules = [
        {
          title: 'Orders',
          load: () =>
            new Promise<ChartModule>((resolve) => (window.arrive = () => resolve({ name: 'late', attach() {} }))),
        },
        { name: 'lines', attach: (chart: ModuleChart) => void (window.says = chart).notice('Orders: not live') },
        { title: 'Orders', load: () => Promise.reject<ChartModule>(new Error('404')) },
      ];
      const format = () => {
        throw new Error('no format');
      };
      window.chart = window.harness.mount({
        width,
        ...(situation === 'no bars' && { pages: [[]] }),
        ...(situation === 'while it loads' && { pages: ['pending'] }),
        unknownSymbol: situation === 'the symbol does not exist',
        chart: {
          modules,
          ...(situation === 'legend: false' && { legend: false }),
          ...(situation === 'after a draw failure' && { priceAxis: { format } }),
        },
      });
    },
    { situation, width },
  );
  await nextFrame(page);
}

/** What stands in the middle of the chart in each situation. */
const MESSAGES: Record<(typeof situations)[number], string> = {
  ...{ 'with bars': '', 'legend: false': '', 'no bars': 'No data', 'while it loads': 'Loading' },
  'the symbol does not exist': 'Unknown symbol',
  'after a draw failure': 'Cannot draw the chart: no format',
  [WITHOUT_WEBGL]: 'WebGL2 is not available in this browser',
};

for (const situation of situations) {
  test(`${situation}: Orders: loading, Orders: error and a notice stand there`, async ({ page }) => {
    await mountMessages(page, situation);
    const message = page.locator('[data-part=message] > div');
    await expect(message).toHaveText(MESSAGES[situation]);
    await expect.poll(() => rows(page)).toEqual(['Orders: error', 'Orders: not live', 'Orders: loading']);
    // Empty, it would be a mark without a text in front of them.
    if (situation === WITHOUT_WEBGL) await expect(page.locator('[data-part=stale]')).toBeHidden();
    for (const text of await rows(page)) {
      await expect(page.locator('[data-part=legend-row]', { hasText: text! })).toBeInViewport({ ratio: 1 });
    }
    // Nothing else has to happen for a message that is new or gone.
    await page.evaluate(() => {
      window.says.notice('Orders: 3, not shown');
      window.arrive();
    });
    await nextFrame(page);
    expect(await rows(page)).toEqual(['Orders: error', 'Orders: 3, not shown']);
    await page.evaluate(() => window.says.notice(null));
    await nextFrame(page);
    expect(await rows(page)).toEqual(['Orders: error']);
    await expect(message).toHaveText(MESSAGES[situation]);
  });
}

test('from createChart on, before the first frame', async ({ page }) => {
  await open(page);
  const text = await page.evaluate(() => {
    const load = () => new Promise<ChartModule>(() => {});
    const { box } = window.harness.mount({ chart: { modules: [{ title: 'Orders', load }] } });
    return box.querySelector('[data-part=legend-row]')?.textContent;
  });
  expect(text).toBe('Orders: loading');
});

test('a notice for the old symbol that the module takes back in the abort is gone when update() returns', async ({
  page,
}) => {
  await open(page);
  await page.evaluate(() => {
    const module: ChartModule = {
      name: 'lines',
      attach({ notice, scope }) {
        notice('AAPL: 1 order');
        scope().signal.addEventListener('abort', () => notice(null));
      },
    };
    window.chart = window.harness.mount({ chart: { modules: [module] } });
  });
  await expectCandles(page);
  expect(await rows(page)).toEqual(['AAPL: 1 order']);
  const text = await page.evaluate(() => {
    window.chart.chart.update({ symbol: 'MSFT' });
    return window.chart.box.textContent;
  });
  expect(text).toContain('MSFT');
  expect(text).not.toContain('AAPL: 1 order');
});

test('in Polish: "Zlecenia: ładowanie"', async ({ page }) => {
  await open(page);
  await page.evaluate(() => {
    const { harness } = window;
    const load = () => new Promise<ChartModule>(() => {});
    const polish = harness.language({ ...harness.pl, texts: { ...harness.pl.texts, Orders: 'Zlecenia' } });
    window.chart = harness.mount({ chart: { modules: [polish, { title: 'Orders', load }] } });
  });
  await nextFrame(page);
  expect(await rows(page)).toEqual(['Zlecenia: ładowanie']);
});

for (const situation of ['with bars', WITHOUT_WEBGL] as const) {
  test(`a long notice at 320 px is whole, ${situation}`, async ({ page }) => {
    await mountMessages(page, situation, 320);
    const text = 'Orders: not live since 12:04, the connection to the broker is lost and what stands here can be old';
    await page.evaluate((text) => window.says.notice(text), text);
    await nextFrame(page);
    const row = page.locator('[data-part=legend-row]', { hasText: text });
    await expect(row).toBeInViewport({ ratio: 1 });
    const { lines, wide } = await row.evaluate((row) => ({
      lines: row.clientHeight / 18,
      wide: row.scrollWidth - row.clientWidth,
    }));
    expect(lines).toBeGreaterThan(1);
    expect(wide).toBe(0);
  });
}

/** Two modules with a notice about the symbol, which they take back in the abort. */
const mountListening = async (page: Page) => {
  await mount(page, { pages: ['pending'] });
  await page.evaluate(() => {
    window.log = [];
    window.listening = (name) => ({
      name,
      attach({ notice, scope, watch }) {
        const follow = ({ signal }: Owner) =>
          signal.addEventListener('abort', () => {
            window.log.push(`${name}: abort`);
            notice(null);
            if (!scope().signal.aborted) follow(scope());
          });
        follow(scope());
        watch(({ symbol, status }) => {
          window.log.push(`${name}: ${symbol} ${status}`);
          notice(`${name}: orders of ${symbol}`);
        });
        return () => window.log.push(`${name}: cleanup`);
      },
    });
    window.chart.chart.update({ modules: [window.listening('a'), window.listening('b')] });
  });
};

test('the scope aborts before watch tells the new symbol; not for an interval, a reload and a datafeed', async ({
  page,
}) => {
  await mountListening(page);
  const logs = await page.evaluate(() => {
    const {
      log,
      chart: { chart },
      harness,
    } = window;
    const logOf = (act: () => void) => (log.splice(0), act(), log.splice(0));
    return {
      interval: logOf(() => chart.update({ interval: '1h' })),
      others: logOf(() => {
        chart.reload();
        chart.update({ datafeed: new harness.FakeDatafeed() });
      }),
      symbol: logOf(() => chart.update({ symbol: 'MSFT' })),
      again: logOf(() => chart.update({ symbol: 'AAPL', interval: '1D' })),
      same: logOf(() => chart.update({ symbol: 'AAPL', timezone: 'UTC' })),
      destroy: logOf(() => chart.destroy()),
    };
  });
  expect(logs).toEqual({
    interval: ['a: AAPL loading', 'b: AAPL loading'],
    others: [],
    symbol: ['a: abort', 'b: abort', 'a: MSFT loading', 'b: MSFT loading'],
    again: ['a: abort', 'b: abort', 'a: AAPL loading', 'b: AAPL loading'],
    // No abort. They hear of the clock, which is a part of the state.
    same: ['a: AAPL loading', 'b: AAPL loading'],
    destroy: ['a: abort', 'b: abort', 'b: cleanup', 'a: cleanup'],
  });
});

test('a module that changes the symbol in attach: the modules before it get the abort', async ({ page }) => {
  await open(page);
  const seen = await page.evaluate(() => {
    const seen: unknown[] = [];
    const first: ChartModule = {
      name: 'first',
      attach: ({ scope }) => scope().signal.addEventListener('abort', () => seen.push('abort')),
    };
    const chooser: ChartModule = {
      name: 'chooser',
      attach({ scope, update }) {
        const old = scope();
        update({ symbol: 'MSFT' });
        seen.push(scope() !== old, scope().signal.aborted);
      },
    };
    const { chart, feed } = window.harness.mount({ chart: { modules: [first, chooser] } });
    return [...seen, chart.state.symbol, feed.calls];
  });
  expect(seen).toEqual(['abort', true, false, 'MSFT', ['resolve MSFT']]);
});

test('a module that chooses a third symbol in the abort: one load, and nobody hears of the second', async ({
  page,
}) => {
  await mount(page, { pages: ['pending'] });
  const { log, calls, state } = await page.evaluate(() => {
    const log: string[] = [];
    const { chart, feed } = window.chart;
    chart.update({
      modules: [
        {
          name: 'chooser',
          attach: ({ scope, update }) => scope().signal.addEventListener('abort', () => update({ symbol: 'TSLA' })),
        },
        ...(['a', 'b'] as const).map((name): ChartModule => ({
          name,
          attach({ scope, watch }) {
            scope().signal.addEventListener('abort', () => log.push(`${name}: abort`));
            watch(({ symbol }) => log.push(`${name}: ${symbol}`));
          },
        })),
      ],
    });
    log.length = feed.calls.length = 0;
    chart.update({ symbol: 'MSFT' });
    return { log, calls: feed.calls.filter((call) => call.startsWith('resolve')), state: chart.state.symbol };
  });
  expect({ log, calls, state }).toEqual({
    log: ['a: abort', 'b: abort', 'a: TSLA', 'b: TSLA'],
    calls: ['resolve TSLA'],
    state: 'TSLA',
  });
});

test('a module that destroys the chart in the abort: nothing is loaded, and nothing is left', async ({ page }) => {
  const thrown: string[] = [];
  page.on('pageerror', (error) => thrown.push(String(error)));
  await mount(page);
  await expectCandles(page);
  const left = await page.evaluate(async () => {
    const { box, chart, feed } = window.chart;
    chart.update({
      modules: [{ name: 'a', attach: ({ scope }) => scope().signal.addEventListener('abort', () => chart.destroy()) }],
    });
    feed.calls.length = 0;
    chart.update({ symbol: 'MSFT' });
    await new Promise(requestAnimationFrame);
    return [box.childNodes.length, feed.calls];
  });
  expect(left).toEqual([0, ['unsubscribe']]);
  expect(thrown).toEqual([]);
});

test('without WebGL2 the scope follows the symbol too, and ends with the chart', async ({ page }) => {
  await noWebGl(page);
  await mountListening(page);
  const logOf = (act: 'interval' | 'symbol' | 'destroy') =>
    page.evaluate((act) => {
      const {
        log,
        chart: { chart },
      } = window;
      log.length = 0;
      if (act === 'destroy') chart.destroy();
      else chart.update(act === 'symbol' ? { symbol: 'MSFT' } : { interval: '1h' });
      return log;
    }, act);
  expect(await logOf('interval')).toEqual(['a: AAPL failed', 'b: AAPL failed']);
  expect(await logOf('symbol')).toEqual(['a: abort', 'b: abort', 'a: MSFT failed', 'b: MSFT failed']);
  expect(await rows(page)).toEqual(['a: orders of MSFT', 'b: orders of MSFT']);
  expect(await logOf('destroy')).toEqual(['a: abort', 'b: abort', 'b: cleanup', 'a: cleanup']);
});

test('before the first load too, nobody hears of a third symbol until the abort has reached every module', async ({
  page,
}) => {
  await mountListening(page);
  const log = await page.evaluate(() => {
    const { harness, listening, log } = window;
    log.length = 0;
    const third: ChartModule = {
      name: 'third',
      attach: ({ scope, update }) => scope().signal.addEventListener('abort', () => update({ symbol: 'TSLA' })),
    };
    const second: ChartModule = { name: 'second', attach: ({ update }) => update({ symbol: 'MSFT' }) };
    // Without the look of the harness, which `watch` would tell too.
    const chart = { modules: [third, listening('a'), listening('b'), second] };
    window.chart = harness.mount({ pages: ['pending'], bare: true, chart });
    return log;
  });
  expect(log).toEqual([
    'a: AAPL loading',
    'b: AAPL loading',
    'a: abort',
    'b: abort',
    'a: TSLA loading',
    'b: TSLA loading',
  ]);
  expect(await rows(page)).toEqual(['a: orders of TSLA', 'b: orders of TSLA']);
});
