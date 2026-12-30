// A module that loads other symbols beside that of the chart: when they ask, whom, and who hears of it.
import { expect, test } from '@playwright/test';
import type { ChartState } from '../../src/types.ts';
import { control, expectCandles, nextFrame, noWebGl, open } from './chart-setup.ts';
import { clearLog, errors, expectLive, log, mountOthers } from './other-symbols-setup.ts';

const asked = (symbol: string) => ['resolve', 'bars latest', 'subscribe'].map((call) => `${symbol}: ${call}`);

test('the main symbol is asked first', async ({ page }) => {
  await mountOthers(page);
  await expectLive(page);
  expect(await log(page)).toEqual([...asked('AAPL'), ...asked('SPX')]);
  expect(await errors(page)).toEqual([]);
});

test('a main symbol that does not exist: the other one loads, and the message of the chart stays', async ({ page }) => {
  await mountOthers(page, { symbol: 'NONE' });
  await expectLive(page);
  expect([...new Set(await log(page))]).toEqual(['NONE: resolve', ...new Set(asked('SPX'))]); // it is asked for again and again
  await expect(page.locator('[data-part=message]')).toContainText('Unknown symbol');
  expect((await errors(page))[0]).toEqual({ code: 'datafeed', module: undefined, message: 'Unknown symbol' });
});

test('a price of another symbol: only the layers of its module hear of it', async ({ page }) => {
  await mountOthers(page);
  await expectLive(page);
  const heard = await page.evaluate(async () => {
    const { chart, feed, harness, others } = window;
    const study = harness.study('study');
    chart.chart.update({ modules: [others, study] });
    const frame = () => new Promise(requestAnimationFrame);
    for (let i = 0; i < 3; i++) await frame();
    const { state } = chart.chart;
    const before = { updates: others.updates.length, study: study.seen.updates.length, draws: study.seen.draws };
    for (const price of [101, 102, 103]) {
      feed.price('SPX', '1m', price);
      await frame();
      await frame();
    }
    return {
      updates: others.updates.length - before.updates,
      study: study.seen.updates.length - before.study,
      hasDrawn: study.seen.draws > before.draws,
      close: others.loaded.SPX!.bars.at(-1)!.close,
      sameState: chart.chart.state === state,
    };
  });
  expect(heard).toEqual({ updates: 3, study: 0, hasDrawn: true, close: 103, sameState: true });
});

test('scrolled back over all pages: the main symbol asks first, and the other one has one page at a time', async ({
  page,
}) => {
  await mountOthers(page);
  await expectLive(page);
  await clearLog(page);
  const most = await page.evaluate(async () => {
    const { chart, feed, others } = window;
    const open = new Map<string, number>();
    let most = 0;
    feed.answers = async (call) => {
      open.set(call, (open.get(call) ?? 0) + 1);
      most = Math.max(most, open.get(call)!);
      await new Promise(requestAnimationFrame);
      open.set(call, open.get(call)! - 1);
    };
    const { controls } = chart.chart as unknown as { controls: { panBy(dx: number, dy: number): void } };
    for (let i = 0; i < 600 && others.updates.at(-1)!.others.SPX! < 1500; i++) {
      controls.panBy(200, 0);
      await new Promise(requestAnimationFrame);
    }
    return { most, bars: others.loaded.SPX!.bars.length, missing: others.loaded.SPX!.missing };
  });
  expect(most).toEqual({ most: 1, bars: 1500, missing: null });
  const pages = (await log(page)).filter((call) => call.includes('older'));
  expect(pages.slice(0, 2)).toEqual(['AAPL: bars older', 'SPX: bars older']);
  expect(pages.filter((call) => call.startsWith('SPX')).length).toBeLessThanOrEqual(5);
});

test('another interval while both have a page on its way: no bar of the old one is seen', async ({ page }) => {
  await mountOthers(page);
  await expectLive(page);
  await page.evaluate(() => {
    const { chart, feed, others } = window;
    const steps = new Set<string>();
    const waiting: (() => void)[] = [];
    Object.assign(window, { steps, go: () => waiting.forEach((answer) => answer()) });
    // The other symbol asks as soon as the main one has its first older page, and that asks for a second one then.
    feed.answers = (call) => {
      const isFirst = feed.log.filter((each) => each === 'AAPL: bars older').length === 1;
      if (call.endsWith('older') && !(isFirst && call.startsWith('AAPL')))
        return new Promise<void>((resolve) => waiting.push(resolve));
    };
    chart.chart.update({
      modules: [
        others,
        {
          name: 'watcher',
          attach({ watch }) {
            watch(({ interval }) => {
              const [first, second] = others.loaded.SPX!.bars;
              steps.add(`${interval} ${first ? second!.time - first.time : 'none'}`);
            });
          },
        },
      ],
    });
  });
  await expect
    .poll(async () => {
      await control(page, 'panBy', 1500, 0);
      return (await log(page)).filter((call) => call.endsWith('older')).sort();
    })
    .toEqual(['AAPL: bars older', 'AAPL: bars older', 'SPX: bars older']);
  await clearLog(page);
  await page.evaluate(() => window.chart.chart.update({ interval: '1h' }));
  await expectLive(page);
  await page.evaluate(() => (window as unknown as { go(): void }).go());
  await nextFrame(page);
  // The symbol is known already.
  expect(await log(page)).toEqual([
    'AAPL: unsubscribe',
    'AAPL: bars latest',
    'AAPL: subscribe',
    'SPX: unsubscribe',
    'SPX: bars latest',
    'SPX: subscribe',
  ]);
  expect(await page.evaluate(() => [...(window as unknown as { steps: Set<string> }).steps])).toEqual([
    '1m 60000',
    '1h none',
  ]);
  expect(await page.evaluate(() => window.others.loaded.SPX!.bars.length)).toBe(300);
});

test('reload(): both load behind their bars', async ({ page }) => {
  await mountOthers(page);
  await expectLive(page);
  await clearLog(page);
  const during = await page.evaluate(() => {
    window.chart.chart.reload();
    const { live, bars, status } = window.others.loaded.SPX!;
    return { live, bars: bars.length, status };
  });
  expect(during).toEqual({ live: false, bars: 300, status: 'ready' });
  await expectLive(page);
  const calls = await log(page);
  expect(calls.filter((call) => call.endsWith('latest')).sort()).toEqual(['AAPL: bars latest', 'SPX: bars latest']);
});

test('another datafeed: a symbol without one of its own follows', async ({ page }) => {
  await mountOthers(page, { own: ['IDX'] });
  await expectLive(page);
  await expectLive(page, 'IDX');
  const next = await page.evaluate(async () => {
    const { chart, harness, others, own } = window;
    const next = new harness.ManyFeed();
    own.log.length = 0;
    chart.chart.update({ datafeed: next });
    while (!others.loaded.SPX!.live) await new Promise(requestAnimationFrame);
    return { next: next.log, own: own.log };
  });
  expect(next.next.filter((call) => call.endsWith('subscribe')).sort()).toEqual(['AAPL: subscribe', 'SPX: subscribe']);
  expect(next.own).toEqual([]);
  expect(await page.evaluate(() => [...window.feed.live.values()].flat().length)).toBe(0);
  expect(await errors(page)).toEqual([]);
});

for (const how of ['in one call', 'in two calls'] as const) {
  test(`another datafeed and another symbol, ${how}: the other symbol has no prices, and one error says so`, async ({
    page,
  }) => {
    await mountOthers(page);
    await expectLive(page);
    const next = await page.evaluate(async (how) => {
      const { chart, harness } = window;
      const next = new harness.ManyFeed();
      if (how === 'in one call') chart.chart.update({ datafeed: next, symbol: 'MSFT' });
      else {
        chart.chart.update({ datafeed: next });
        chart.chart.update({ symbol: 'MSFT' });
      }
      while (!chart.chart.state.live || !chart.errors.length) await new Promise(requestAnimationFrame);
      return next.log;
    }, how);
    expect(next.filter((call) => call.startsWith('SPX: bars') || call === 'SPX: subscribe')).toEqual([]);
    expect(
      await page.evaluate(() => {
        const { status, bars, live, message } = window.others.loaded.SPX!;
        return { status, bars: bars.length, live, message };
      }),
    ).toEqual({ status: 'failed', bars: 0, live: false, message: 'Not from the data source of the chart' });
    const [error, ...more] = await errors(page);
    expect(more).toEqual([]);
    expect(error).toMatchObject({ code: 'module-error', module: 'loads' });
    expect(error!.message).toContain('SPX');
  });
}

test('a page that picks another interval as soon as the chart is ready: the other symbol asks once', async ({
  page,
}) => {
  await open(page);
  const calls = await page.evaluate(async () => {
    const { harness } = window;
    const feed = new harness.ManyFeed();
    const loads = harness.loads({ SPX: undefined });
    const onChange = ({ status, interval }: ChartState) => {
      if (status === 'ready' && interval === '1m') chart.chart.update({ interval: '1h' });
    };
    const chart = harness.mount({ chart: { interval: '1m', datafeed: feed, modules: [loads], onChange } });
    while (!loads.loaded.SPX?.live) await new Promise(requestAnimationFrame);
    return feed.log.filter((call) => call.includes('bars'));
  });
  expect(calls).toEqual(['AAPL: bars latest', 'AAPL: bars latest', 'SPX: bars latest']);
});

test('a page that ends the chart as soon as it is ready: the other symbol asks for nothing', async ({ page }) => {
  await open(page);
  const calls = await page.evaluate(async () => {
    const { harness } = window;
    const feed = new harness.ManyFeed();
    let gone = false;
    const onChange = ({ status }: ChartState) => {
      if (status === 'ready') chart.chart.destroy();
      gone ||= status === 'ready';
    };
    const chart = harness.mount({
      chart: { interval: '1m', datafeed: feed, modules: [harness.loads({ SPX: undefined })], onChange },
    });
    while (!gone) await new Promise(requestAnimationFrame);
    await new Promise((resolve) => setTimeout(resolve, 100));
    return { calls: feed.log.filter((call) => call.startsWith('SPX')), live: [...feed.live.values()].flat().length };
  });
  expect(calls).toEqual({ calls: [], live: 0 });
});

test('a symbol that is loaded while the chart loads another interval asks after the main one', async ({ page }) => {
  await mountOthers(page, { follow: [] });
  await expectCandles(page);
  await clearLog(page);
  await page.evaluate(() => {
    const { chart, harness, others } = window;
    chart.chart.update({ interval: '1h' });
    window.others = harness.loads({ SPX: undefined }, 'later');
    chart.chart.update({ modules: [others, window.others] });
  });
  await expectLive(page);
  expect((await log(page)).slice(-6)).toEqual([
    'AAPL: unsubscribe',
    'AAPL: bars latest',
    'AAPL: subscribe',
    ...asked('SPX'),
  ]);
});

test('a second chart with the same datafeed has symbols and subscriptions of its own', async ({ page }) => {
  await mountOthers(page);
  await expectLive(page);
  const live = await page.evaluate(async () => {
    const { harness, feed } = window;
    const loads = harness.loads({ SPX: undefined });
    const second = harness.mount({ chart: { interval: '1h', datafeed: feed, modules: [loads] } });
    while (!loads.loaded.SPX!.live) await new Promise(requestAnimationFrame);
    const both = feed.live.get('SPX')!.length;
    second.chart.destroy();
    return { both, after: feed.live.get('SPX')!.length, first: window.others.loaded.SPX!.live };
  });
  expect(live).toEqual({ both: 2, after: 1, first: true });
});

for (const end of ['remove', 'module', 'chart'] as const) {
  const names = { remove: 'the symbol is removed', module: 'its module leaves', chart: 'the chart is destroyed' };
  test(`${names[end]}: its subscription ends`, async ({ page }) => {
    await mountOthers(page);
    await expectLive(page);
    const live = await page.evaluate(async (end) => {
      const { chart, feed, others } = window;
      if (end === 'remove') others.loaded.SPX!.remove();
      else if (end === 'module') chart.chart.update({ modules: [] });
      else chart.chart.destroy();
      await new Promise(requestAnimationFrame);
      return ['AAPL', 'SPX'].map((symbol) => feed.live.get(symbol)!.length);
    }, end);
    expect(live).toEqual([end === 'chart' ? 0 : 1, 0]);
    expect(await errors(page)).toEqual([]);
  });
}

test('its connection is cut: only the other symbol says so', async ({ page }) => {
  await mountOthers(page);
  await expectLive(page);
  const heard = await page.evaluate(async () => {
    const { chart, feed, others } = window;
    const states: ChartState[] = [];
    chart.chart.update({ onChange: (state) => states.push(state) });
    feed.live.get('SPX')!.at(-1)!.onDisconnect();
    await new Promise(requestAnimationFrame);
    await new Promise(requestAnimationFrame);
    return { spx: others.loaded.SPX!.live, main: chart.chart.state.live, changes: states.length };
  });
  expect(heard).toEqual({ spx: false, main: true, changes: 0 });
  await expect(page.locator('[data-part=legend]')).not.toContainText('Not live');
});

test('its bars fail: the error has the name of the module and of the symbol, and the chart goes on', async ({
  page,
}) => {
  await mountOthers(page, { follow: [], own: ['IDX'] });
  await expectLive(page, 'IDX');
  const other = await page.evaluate(async () => {
    const { chart, harness, own } = window;
    own.answers = (call) => {
      if (call.endsWith('latest')) throw new Error('Too many requests');
    };
    const loads = harness.loads({ DAX: own }, 'more');
    chart.chart.update({ modules: [loads] });
    while (loads.loaded.DAX?.status !== 'failed') await new Promise(requestAnimationFrame);
    return { message: loads.loaded.DAX.message, status: chart.chart.state.status };
  });
  expect(other).toEqual({ message: 'Too many requests', status: 'ready' });
  expect(await errors(page)).toEqual([{ code: 'datafeed', module: 'more', message: 'DAX: Too many requests' }]);
  await expect(page.locator('[data-part=message]')).not.toContainText('Too many requests');
});

test('a hidden chart asks for no page, and for one when it is seen again', async ({ page }) => {
  await mountOthers(page);
  await expectLive(page);
  await clearLog(page);
  await page.evaluate(() => void (window.chart.box.style.display = 'none'));
  await nextFrame(page);
  await control(page, 'panBy', 1500, 0);
  await page.waitForTimeout(300);
  expect(await log(page)).toEqual([]);
  await page.evaluate(() => void (window.chart.box.style.display = ''));
  await expect.poll(() => log(page)).toEqual(['AAPL: bars older', 'SPX: bars older']);
});

test('without WebGL2 nobody is asked, and nothing throws', async ({ page }) => {
  await noWebGl(page);
  await mountOthers(page);
  await nextFrame(page);
  expect(await log(page)).toEqual([]);
  expect(
    await page.evaluate(() => {
      const { status, bars, live } = window.others.loaded.SPX!;
      return { status, bars: bars.length, live };
    }),
  ).toEqual({ status: 'loading', bars: 0, live: false });
  expect((await errors(page)).map(({ code }) => code)).toEqual(['webgl-unavailable']);
});
