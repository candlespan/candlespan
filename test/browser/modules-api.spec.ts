// What the page has in its hands: chart.modules, chart.ready() and chart.state.
import { expect, test, type Page } from '@playwright/test';
import type { ChartState } from '../../src/types.ts';
import type { Counter } from '../helpers/counter.ts';
import { colored, confirmLive, expectCandles, mount, mountReporting, nextFrame, noWebGl, open } from './chart-setup.ts';
import { errors } from './modules-setup.ts';

type Counters = Readonly<Record<string, Counter | undefined>>;

const shownMessage = (page: Page) => page.locator('[data-part=message] > div').textContent();

const state = (page: Page) => page.evaluate(() => window.chart.chart.state);

for (const webGl of [true, false]) {
  const where = webGl ? '' : ', without WebGL2 too';

  test(`an API is there right after createChart, and gone with its module${where}`, async ({ page }) => {
    if (!webGl) await noWebGl(page);
    await open(page);
    const result = await page.evaluate(() => {
      const { harness } = window;
      const module = harness.counter();
      const { chart } = harness.mount({ chart: { modules: [harness.study(), module] } });
      const modules = chart.modules as Counters;
      const kept = modules.counter!;
      const results: unknown[] = [Object.keys(modules), kept.add(5), chart.modules === modules];
      chart.update({ modules: [module] });
      results.push(modules.counter === kept);
      const next = harness.counter();
      chart.update({ modules: [next] });
      results.push(modules.counter === kept, kept.add(6), modules.counter!.add(7));
      const last = modules.counter!;
      chart.destroy();
      results.push(last.add(8), Object.keys(modules));
      return { results, calls: [module.seen.calls, next.seen.calls], cleaned: module.seen.cleaned };
    });
    expect(result).toEqual({
      results: [['counter'], 1, true, true, false, undefined, 1, undefined, []],
      calls: [[5], [7]],
      cleaned: 1,
    });
  });

  test(`ready waits for the last lazy module${where}`, async ({ page }) => {
    if (!webGl) await noWebGl(page);
    await open(page);
    const result = await page.evaluate(async () => {
      const { harness } = window;
      const arrivals: (() => void)[] = [];
      const lazy = (name: string) => () =>
        new Promise<ReturnType<typeof harness.counter<string>>>((resolve) => {
          arrivals.push(() => resolve(harness.counter(name)));
        });
      const { chart } = harness.mount({ chart: { modules: [lazy('a'), harness.counter('b'), lazy('c')] } });
      let apis: Counters | undefined;
      const ready = chart.ready().then((all) => (apis = all as Counters));
      const seen: unknown[] = [];
      for (const arrive of arrivals.reverse()) {
        seen.push([Object.keys(chart.modules), apis]);
        arrive();
        await new Promise((resolve) => setTimeout(resolve));
      }
      const { a, b, c } = await ready;
      seen.push([a!.add(1), b!.add(1), c!.add(1)]);
      // Without lazy entries there is nothing to wait for.
      chart.update({ modules: [harness.counter('d')] });
      return [...seen, Object.keys(await chart.ready())];
    });
    expect(result).toEqual([[['b'], undefined], [['b', 'c'], undefined], [1, 1, 1], ['d']]);
  });
}

test('an API call changes the picture, and one that throws reaches the page while the module stays', async ({
  page,
}) => {
  await mount(page);
  await expectCandles(page);
  await page.evaluate(() => {
    const { chart } = window.chart;
    let color = '#ffff00';
    const box = {
      name: 'box',
      attach({ main, redraw }: Parameters<ReturnType<typeof window.harness.study>['attach']>[0]) {
        main.addLayer({ draw: (painter) => painter.rect(0, 0, 50, 50, color) });
        const paint = (next: string) => {
          if (!next.startsWith('#')) throw new RangeError(`No color: ${next}`);
          color = next;
          redraw();
        };
        return { api: { paint } };
      },
    };
    chart.update({ modules: [box] });
  });
  const paint = (color: string) =>
    page.evaluate((color) => {
      const { box } = window.chart.chart.modules as { box?: { paint(color: string): void } };
      try {
        return box!.paint(color);
      } catch (error) {
        return String(error);
      }
    }, color);
  await nextFrame(page);
  expect(await colored(page, '#ffff00')).toBeGreaterThan(0);
  expect(await paint('#ff00ff')).toBeUndefined();
  await nextFrame(page);
  expect([await colored(page, '#ffff00'), (await colored(page, '#ff00ff')) > 0]).toEqual([0, true]);
  expect(await paint('red')).toBe('RangeError: No color: red');
  await nextFrame(page);
  expect(await colored(page, '#ff00ff')).toBeGreaterThan(0);
  expect(await errors(page)).toEqual([]);
});

test('ready rejects with what onError gets, before and after the call, and the chart stays live', async ({ page }) => {
  await mount(page);
  await expectCandles(page);
  await confirmLive(page);
  const same = await page.evaluate(async () => {
    const { chart, errors } = window.chart;
    chart.update({ modules: [window.harness.counter(), () => Promise.reject(new Error('404'))] });
    const reasonOf = (ready: Promise<unknown>) =>
      ready.then(
        () => 'resolved',
        (reason: unknown) => reason,
      );
    const reasons = [await reasonOf(chart.ready()), await reasonOf(chart.ready())];
    return reasons.map((reason) => reason === errors[0]);
  });
  expect(same).toEqual([true, true]);
  expect(await errors(page)).toEqual(['module-failed A module could not be loaded: 404']);
  const last = await page.evaluate(() => {
    const { chart, feed } = window.chart;
    feed.emit({ ...window.harness.generateBars(120, { step: 86_400_000 }).at(-1)!, close: 104 });
    return [chart.state.status, chart.state.live, (chart.modules as Counters).counter!.add(1)];
  });
  expect(last).toEqual(['ready', true, 1]);
  await expect(page.locator('[data-part=legend]')).toContainText('104.00');
});

test('ready rejects when the chart is destroyed first or already was, and only who called it hears of it', async ({
  page,
}) => {
  await open(page);
  const { reasons, unhandled } = await page.evaluate(async () => {
    let unhandled = 0;
    addEventListener('unhandledrejection', () => unhandled++);
    const { harness } = window;
    const never = () => new Promise<never>(() => {});
    const failing = () => Promise.reject(new Error('404'));
    // Nobody asks these two.
    harness.mount({ chart: { modules: [failing] } });
    harness.mount({ chart: { modules: [never] } }).chart.destroy();
    const { chart } = harness.mount({ chart: { modules: [never] } });
    const first = chart.ready();
    chart.destroy();
    const nameOf = (ready: Promise<unknown>) =>
      ready.then(
        () => 'resolved',
        (reason: Error) => reason.name,
      );
    const reasons = [await nameOf(first), await nameOf(chart.ready())];
    await new Promise((resolve) => setTimeout(resolve, 100));
    return { reasons, unhandled };
  });
  expect(reasons).toEqual(['AbortError', 'AbortError']);
  expect(unhandled).toBe(0);
});

test('state: loading right after createChart, then what onChange gets and already new inside it, the last one after destroy', async ({
  page,
}) => {
  await open(page);
  const { first, last, wrong, statuses } = await page.evaluate(async () => {
    const wrong: ChartState[] = [];
    const statuses: string[] = [];
    const { harness } = window;
    const onChange = (state: ChartState) => {
      statuses.push(state.status);
      if (window.chart.chart.state !== state) wrong.push(state);
    };
    window.chart = harness.mount({ chart: { onChange } });
    const { chart } = window.chart;
    const first = chart.state;
    while (chart.state.status !== 'ready') await new Promise(requestAnimationFrame);
    const before = chart.state;
    chart.update({ symbol: 'MSFT' });
    const switched = chart.state;
    chart.destroy();
    chart.update({ symbol: 'TSLA' });
    return { first, last: [before.symbol, switched.symbol, chart.state === switched], wrong, statuses };
  });
  expect(first).toMatchObject({
    symbol: 'AAPL',
    interval: '1D',
    info: null,
    status: 'loading',
    message: null,
    live: false,
  });
  expect(last).toEqual(['AAPL', 'MSFT', true]);
  expect(wrong).toEqual([]);
  expect(statuses).toEqual(['ready', 'loading']);
});

test('state: failed with the text on the chart after a failed load, and without it once it loads again', async ({
  page,
}) => {
  await mountReporting(page, { unknownSymbol: true });
  await expect.poll(async () => (await state(page)).status).toBe('failed');
  const { message } = await state(page);
  expect(message).toContain('Unknown symbol');
  expect(await shownMessage(page)).toBe(message);
  expect(await page.evaluate(() => window.states.map((each) => [each.status, each.message]))).toEqual([
    ['failed', message],
  ]);
  await page.getByRole('button', { name: 'Retry' }).click();
  await expect
    .poll(() => page.evaluate(() => window.states.map((each) => each.message)))
    .toEqual([message, null, message]);
});

test('state: failed with the text on the chart without WebGL2, where onChange is never called', async ({ page }) => {
  await noWebGl(page);
  await mountReporting(page, { chart: { symbol: 'MSFT' } });
  const now = await state(page);
  expect(now).toMatchObject({ symbol: 'MSFT', info: null, status: 'failed', live: false });
  expect(now.message).toContain('WebGL2 is not available');
  expect(await shownMessage(page)).toBe(now.message);
  await page.evaluate(() => window.chart.chart.destroy());
  expect(await state(page)).toEqual(now);
  expect(await page.evaluate(() => window.states)).toEqual([]);
});
