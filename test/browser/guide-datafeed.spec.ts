// The samples that stand between a chart and a server, run as they stand in the documents.
import { expect, test } from '@playwright/test';
import { open } from './chart-setup.ts';
import { samples, serve } from './samples-setup.ts';

/** The sample of the page about datafeeds that exports `name`. */
const other = (name: string) =>
  samples.find(({ path, code }) => path !== 'docs/modules.md' && code.includes(`export function ${name}(`))!;

test('showWithPrice: the price next to the chart is the one of its symbol, never that of a compared one or of a refused bar', async ({
  page,
}) => {
  await open(page);
  await page.evaluate(
    async (url) => {
      const { showWithPrice } = await import(url);
      const { FakeDatafeed, compare, generateBars } = window.harness;
      const bars = generateBars(5);
      const last = bars.at(-1)!;
      // One connection per symbol, as of a server.
      const live = new Map<string, { onBar(bar: object): void; onDisconnect(): void }>();
      const info = new FakeDatafeed().info;
      const closes: Record<string, number> = { ACME: 100, SPX: 555, MSFT: 300 };
      const box = document.body.appendChild(document.createElement('div'));
      box.style.cssText = 'width: 800px; height: 400px';
      const chart = showWithPrice(box, {
        resolveSymbol: async (id: string) => ({ ...info, id, name: id }),
        getBars: async ({ symbol, before }: { symbol: { id: string }; before?: number }) =>
          before === undefined ? [...bars.slice(0, -1), { ...last, high: 1000, low: 1, close: closes[symbol.id] }] : [],
        subscribeBars(
          { symbol }: { symbol: { id: string } },
          handlers: { onBar(bar: object): void; onDisconnect(): void },
        ) {
          live.set(symbol.id, handlers);
          return () => {};
        },
      });
      chart.update({ modules: [compare({ initial: [{ symbol: 'SPX' }] })] });
      const send = (id: string, close: number, more = {}) =>
        live.get(id)!.onBar({ ...last, high: 1000, low: 1, close, ...more });
      Object.assign(window, {
        sample: {
          chart,
          box,
          send,
          isFollowed: (id: string) => live.has(id),
          lose: (id: string) => live.get(id)!.onDisconnect(),
        },
      });
    },
    await serve(page, other('showWithPrice')),
  );
  type Sample = {
    chart: { update(to: object): void };
    box: HTMLElement;
    send(id: string, close: number, more?: object): void;
    isFollowed(id: string): boolean;
    lose(id: string): void;
  };
  const act = (run: string) =>
    page.evaluate((run) => new Function('sample', run)((window as unknown as { sample: Sample }).sample), run);
  const price = page.locator('p');
  // A machine that stood still for more than 5 seconds has slept for the chart, and it asks again before it is live.
  const soon = { timeout: 20_000 };
  await expect(price).toHaveText('ACME 100.00', soon);
  await expect
    .poll(() => page.evaluate(() => (window as unknown as { sample: Sample }).sample.isFollowed('SPX')))
    .toBe(true);
  // The compared symbol and a bar that the chart refuses come first, so the price that follows shows that they were passed by.
  await page.evaluate(() => {
    const { sample } = window as unknown as { sample: Sample };
    const seen: string[] = [];
    new MutationObserver(() => seen.push(document.querySelector('p')!.textContent!)).observe(
      document.querySelector('p')!,
      { childList: true },
    );
    Object.assign(sample, { seen });
    sample.send('SPX', 556);
    sample.send('ACME', 7, { closed: 'false' });
  });
  await page.evaluate(
    () => new Promise<void>((done) => requestAnimationFrame(() => requestAnimationFrame(() => done()))),
  );
  await act("sample.send('ACME', 101)");
  await expect(price).toHaveText('ACME 101.00', soon);
  const seen = await page.evaluate(() => (window as unknown as { sample: { seen: string[] } }).sample.seen);
  expect(seen.filter((text) => !/^ACME 10[01]\.00( \(not live\))?$/.test(text))).toEqual([]);
  // Nobody sees the chart: no price, and the newest one when it is back.
  await act("sample.box.style.display = 'none'");
  await expect(price).toHaveText('');
  await act("sample.send('ACME', 102)");
  await act("sample.box.style.display = ''");
  await expect(price).toHaveText('ACME 102.00', soon);
  await act("sample.lose('ACME')");
  await expect(price).toHaveText('ACME 102.00 (not live)');
  await act("sample.chart.update({ symbol: 'MSFT' })");
  await expect(price).toHaveText('MSFT 300.00', soon);
});

test('cleaned: bars twice, out of order and broken make a page that the chart takes', async ({ page }) => {
  await open(page);
  const result = await page.evaluate(
    async (url) => {
      const { cleaned } = await import(url);
      const [a, b, c] = window.harness.generateBars(3) as [object, object, { close: number }];
      const good = cleaned([
        c,
        null,
        a,
        { ...b, close: NaN },
        b,
        { ...c, high: 1, low: 2 },
        { ...c, close: 7 },
        { ...a, low: 0 },
      ]);
      // The chart takes true, false and nothing. One other value would make the whole page invalid.
      const closed = cleaned([
        { ...a, closed: 'false' },
        { ...b, closed: null },
        { ...c, closed: true },
      ]).map((bar: { closed?: unknown }) => bar.closed ?? 'missing');
      let thrown = '';
      try {
        cleaned([{ ...a, open: undefined }]);
      } catch (error) {
        thrown = String(error);
      }
      return {
        same: JSON.stringify(good) === JSON.stringify([a, b, { ...c, close: 7 }]),
        empty: cleaned([]),
        closed,
        thrown,
      };
    },
    await serve(page, other('cleaned')),
  );
  expect(result).toEqual({
    same: true,
    empty: [],
    closed: ['missing', 'missing', true],
    thrown: 'Error: No prices at the moment',
  });
});

test('appDatafeed: a chart lives on the messages of an app, and hears when the app is in the background', async ({
  page,
}) => {
  await open(page);
  const url = await serve(page, other('appDatafeed'));
  await page.evaluate(async (url) => {
    const { appDatafeed } = await import(url);
    const { FakeDatafeed, createChart, generateBars } = window.harness;
    type Message = { type: string; id: number; before?: number; symbol: string; limit?: number };
    const asked: Message[] = [];
    const { datafeed, receive } = appDatafeed((message: Message) => {
      asked.push(JSON.parse(JSON.stringify(message)));
      const { type, id, symbol, before } = message;
      if (symbol === 'NOPE') {
        setTimeout(() => receive({ type: 'answer', id, error: 'Unknown symbol' }));
      } else if (type === 'resolveSymbol') {
        setTimeout(() => receive({ type: 'answer', id, result: { ...new FakeDatafeed().info, id: symbol } }));
      } else if (type === 'getBars') {
        setTimeout(() => receive({ type: 'answer', id, result: before ? [] : generateBars(100) }));
      }
    });
    const box = document.body.appendChild(document.createElement('div'));
    box.style.height = '400px';
    const chart = createChart(box, { symbol: 'AAPL', interval: '1m', datafeed });
    Object.assign(window, { app: { asked, receive, chart } });
  }, url);
  const state = () =>
    page.evaluate(() => {
      const { status, live, message } = (
        window as unknown as { app: { chart: { state: { status: string; live: boolean; message: string } } } }
      ).app.chart.state;
      return [status, live, message];
    });
  const receive = (message: object) =>
    page.evaluate(
      (message) => (window as unknown as { app: { receive(message: object): void } }).app.receive(message),
      message,
    );
  // The app has not said yet that its connection is open.
  await expect.poll(state).toEqual(['ready', false, null]);
  await receive({ type: 'connection', isUp: true });
  await expect.poll(state).toEqual(['ready', true, null]);
  await receive({ type: 'connection', isUp: false });
  expect(await state()).toEqual(['ready', false, null]);
  await receive({ type: 'connection', isUp: true });
  await expect.poll(state).toEqual(['ready', true, null]);
  const id = await page.evaluate(() => {
    const { asked } = (window as unknown as { app: { asked: { type: string; id: number }[] } }).app;
    return asked.find(({ type }) => type === 'subscribe')!.id;
  });
  await receive({
    type: 'bar',
    id,
    bar: { time: Date.UTC(2026, 0, 1, 1, 39), open: 1, high: 777, low: 1, close: 777 },
  });
  await expect(page.locator('[data-part=legend]')).toContainText('777.00');
  await page.evaluate(() =>
    (window as unknown as { app: { chart: { update(to: object): void } } }).app.chart.update({ symbol: 'NOPE' }),
  );
  await expect.poll(state).toEqual(['failed', false, 'Unknown symbol']);
});

test('appDatafeed: what an app still sends to the page from before a reload does not get to the new one', async ({
  page,
}) => {
  await open(page);
  const heard = await page.evaluate(
    async (url) => {
      const { appDatafeed } = await import(url);
      const { info } = new window.harness.FakeDatafeed();
      const load = () => {
        let id = 0;
        const heard: number[] = [];
        const { datafeed, receive } = appDatafeed((message: { id: number }) => (id = message.id));
        datafeed.subscribeBars(
          { symbol: info, interval: '1m' },
          { onBar: ({ close }: { close: number }) => heard.push(close), onDisconnect() {}, onReconnect() {} },
        );
        return { id, heard, receive };
      };
      const before = load();
      await new Promise((resolve) => setTimeout(resolve, 20)); // a reload takes longer
      const now = load();
      const bar = { time: 0, open: 1, high: 9, low: 1 };
      now.receive({ type: 'bar', id: before.id, bar: { ...bar, close: 2 } });
      now.receive({ type: 'bar', id: now.id, bar: { ...bar, close: 3 } });
      return now.heard;
    },
    await serve(page, other('appDatafeed')),
  );
  expect(heard).toEqual([3]);
});

test('withClosedBars: a bar that has ended gets its last state from the history, and a failure asks the chart to look again', async ({
  page,
}) => {
  await open(page);
  const result = await page.evaluate(
    async (url) => {
      const { withClosedBars } = await import(url);
      const { FakeDatafeed, generateBars } = window.harness;
      const bars = generateBars(6);
      const [ended, next, later] = bars.slice(3) as [(typeof bars)[0], (typeof bars)[0], (typeof bars)[0]];
      const soon = () => new Promise((resolve) => setTimeout(resolve, 50));

      const feed = new FakeDatafeed();
      const heard: string[] = [];
      const end = withClosedBars(feed).subscribeBars(
        { symbol: feed.info, interval: '1m' },
        {
          onBar: ({ time, close, closed }: { time: number; close: number; closed?: boolean }) =>
            heard.push(
              [bars.findIndex((bar) => bar.time === time), close, closed]
                .filter((each) => each !== undefined)
                .join(' '),
            ),
          onDisconnect: () => heard.push('lost'),
          onReconnect: () => heard.push('back'),
        },
      );
      feed.pages = [[{ ...ended, close: 7 }], new Error('down')];
      feed.emit({ ...ended, close: 5 });
      feed.emit({ ...ended, close: 6 });
      await soon();
      const asked = feed.calls.length;
      feed.emit({ ...next, close: 8 });
      await soon();
      feed.emit({ ...later, close: 9 });
      await soon();
      // The connection is lost while the history is asked, and that fails too: only the feed knows when it is back.
      heard.push('|');
      feed.pages = [new Error('down')];
      feed.emit({ ...later, time: later.time + 60_000, close: 10 });
      feed.disconnect();
      await soon();
      heard.push('|');
      feed.reconnect();
      end();
      return {
        asked,
        calls: feed.calls
          .slice(1)
          .map((call) => call.replace(String(next.time), 'next').replace(String(later.time), 'later')),
        heard,
      };
    },
    await serve(page, other('withClosedBars')),
  );
  expect(result.asked).toBe(1); // the subscription, and nothing while the same bar goes on
  expect(result.calls.slice(0, 2)).toEqual(['bars before next', 'bars before later']);
  expect(result.calls.at(-1)).toBe('unsubscribe');
  expect(result.heard.join(', ')).toBe('3 5, 3 6, 4 8, 3 7 true, 5 9, lost, back, |, -1 10, lost, |, back');
});
