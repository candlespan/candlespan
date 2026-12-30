// What the page changes, and what becomes of it in the chart. For every wrapper.
import { expect } from '@playwright/test';
import { countFrames, nextFrame, noWebGl, recordTexts } from './chart-setup.ts';
import { calls, expectLive, loads, mountLive, picture, seen, test, type Open } from './wrapper-setup.ts';

declare global {
  interface Window {
    frameRequests: number;
    log: string[];
    arrive(): void; // gives what the test holds back: a page of bars, the code of a module
  }
}

export function testOptions(open: Open): void {
  test('1,000 live ticks: 0 renders, the last price is drawn', async ({ page }) => {
    await recordTexts(page);
    await mountLive(page, open);
    const before = await seen(page);
    const price = await page.evaluate(async () => {
      const { texts } = window as unknown as { texts: unknown[] };
      const last = window.harness.generateBars(120, { step: 86_400_000 }).at(-1)!;
      const tick = (cents: number) =>
        window.app.feed.emit({ ...last, close: last.close + cents / 100, high: last.high + cents / 100 });
      for (let i = 1; i <= 1000; i++) {
        tick(i);
        if (i % 100 === 0) await new Promise(requestAnimationFrame);
        if (i === 999) texts.length = 0;
      }
      return (last.close + 10).toFixed(2);
    });
    await nextFrame(page);
    expect(
      await page.evaluate(() => (window as unknown as { texts: { text: string }[] }).texts.map(({ text }) => text)),
    ).toContain(price);
    await expect(page.locator('[data-part=legend]')).toContainText(`Close\u00a0${price}`);
    expect(await seen(page)).toEqual(before);
    expect(before).toEqual({ charts: 1, parent: 1, component: 1 });
  });

  test('1,000 renders of the parent: 0 frames, 0 requests, 1 chart', async ({ page }) => {
    await countFrames(page);
    await mountLive(page, open);
    await nextFrame(page);
    const requests = await calls(page);
    const frames = await page.evaluate(async () => {
      const before = window.frameRequests;
      for (let i = 1; i <= 1000; i++) {
        const { modules, style } = window.app.props;
        await window.app.set({
          onChange() {},
          onError() {},
          modules: [...modules!],
          style: { ...style },
          className: `render-${i}`,
        });
      }
      await new Promise((resolve) => setTimeout(resolve, 100));
      return window.frameRequests - before;
    });
    expect(frames).toBe(0);
    expect(await calls(page)).toEqual(requests);
    expect(await seen(page)).toEqual({ charts: 1, parent: 1001, component: 1001 });
    await expect(page.locator('.render-1000 > [role=group]')).toHaveCount(1);
  });

  test('inline onChange and onError: the newest one is called, no request', async ({ page }) => {
    await mountLive(page, open);
    const requests = await calls(page);
    await page.evaluate(async () => {
      window.log = [];
      for (const name of ['first', 'second']) {
        await window.app.set({
          onChange: ({ live }) => window.log.push(`${name} ${live}`),
          onError: ({ code }) => window.log.push(`${name} ${code}`),
        });
      }
      window.app.feed.disconnect();
      window.app.feed.emit({ time: 0, open: NaN, high: 1, low: 1, close: 1 });
    });
    expect(await page.evaluate(() => window.log)).toEqual(['second false', 'second invalid-data']);
    expect(await calls(page)).toEqual(requests);
  });

  test('without onError the console has the error, also after the prop came and went', async ({ page }) => {
    await mountLive(page, open);
    const log = await page.evaluate(async () => {
      const log: string[] = [];
      console.error = (error) => log.push(`console ${error.code}`);
      const last = window.harness.generateBars(120, { step: 86_400_000 }).at(-1)!;
      const report = () => {
        // A good one first, because several bad ones in a row are reported once more.
        for (const close of [last.close, NaN]) window.app.feed.emit({ ...last, close });
      };
      report();
      await window.app.set({ onError: ({ code }) => log.push(`page ${code}`) });
      report();
      await window.app.set({ onError: undefined });
      report();
      return log;
    });
    expect(log).toEqual(['console invalid-data', 'page invalid-data', 'console invalid-data']);
  });

  test('symbol and interval in one render: one load', async ({ page }) => {
    await mountLive(page, open);
    const before = (await loads(page)).length;
    const symbols = await page.evaluate(async () => {
      const { app } = window;
      const seen: string[] = [];
      await app.set({
        symbol: 'MSFT',
        interval: '1h',
        onChange: ({ symbol, interval }) => seen.push(`${symbol} ${interval}`),
      });
      return seen;
    });
    // The handler of the same render, and before the render is over.
    expect(symbols).toEqual(['MSFT 1h']);
    await expect.poll(() => calls(page)).toEqual(expect.arrayContaining(['resolve MSFT']));
    await nextFrame(page);
    expect((await loads(page)).slice(before)).toEqual(['unsubscribe', 'resolve MSFT', 'subscribe']);
    expect((await seen(page)).charts).toBe(1);
  });

  test('the page chooses a symbol, and before it renders the chart reports something about the one before: the choice stays', async ({
    page,
  }) => {
    await mountLive(page, open);
    const symbols = await page.evaluate(async () => {
      const { app } = window;
      // As the guides show it: what the chart reports counts if it differs from what these options gave it.
      const choose = (symbol: string) =>
        app.choose({
          symbol,
          onChange(state) {
            window.log.push(`${state.symbol} ${state.live}`);
            if (state.symbol !== symbol) choose(state.symbol);
          },
        });
      window.log = [];
      choose('AAPL');
      await app.set({});
      choose('MSFT');
      app.feed.disconnect();
      await app.set({});
      return [app.props.symbol, app.ref.current!.state.symbol];
    });
    expect(symbols).toEqual(['MSFT', 'MSFT']);
    expect((await page.evaluate(() => window.log)).slice(0, 2)).toEqual(['AAPL false', 'MSFT false']);
  });

  test('five new datafeeds at once, then another symbol: it does not wait for them', async ({ page, logged }) => {
    await open(page);
    const asked = await page.evaluate(async () => {
      const { wrapper } = window;
      const app = wrapper.mount({});
      let datafeed = app.feed;
      for (let i = 0; i < 5; i++) await app.set({ datafeed: (datafeed = wrapper.feed()) });
      await app.set({ symbol: 'MSFT' });
      // One that waits does so for a second and longer.
      await new Promise((resolve) => setTimeout(resolve));
      return datafeed.calls;
    });
    expect(asked).toContain('resolve MSFT');
    // Only of the wrappers that slow down a page that makes a datafeed in every render.
    for (const text of logged.splice(0)) expect(text).toMatch(/^candlespan: "datafeed" /);
  });

  test('without WebGL2 another symbol reaches the page as in any other chart, once', async ({ page }) => {
    await noWebGl(page);
    await open(page);
    const told = await page.evaluate(async () => {
      const told: string[] = [];
      const app = window.wrapper.mount({
        onError() {},
        onChange: ({ symbol, interval, status }) => void told.push(`${symbol} ${interval} ${status}`),
      });
      await app.set({ symbol: 'MSFT', interval: '1h', timezone: 'Asia/Tokyo' });
      await app.set({ className: 'other' });
      return [...told, `${app.ref.current!.state.symbol} in the chart`];
    });
    expect(told).toEqual(['MSFT 1h failed', 'MSFT in the chart']);
  });

  test('timezone, another theme module, another language module: frames, no request, the other modules are not attached again', async ({
    page,
  }) => {
    await countFrames(page);
    await open(page);
    await page.evaluate(() => {
      const { wrapper, harness } = window;
      window.studies = [harness.study('kept')];
      const datafeed = wrapper.feed({ pages: [harness.generateBars(120, { step: 3_600_000 })] });
      window.app = wrapper.mount({ datafeed, interval: '1h', modules: [...wrapper.look(), ...window.studies] });
    });
    await expectLive(page);
    await nextFrame(page);
    const requests = await calls(page);
    const overlay = () =>
      page.evaluate(() => window.app.box.querySelector<HTMLCanvasElement>('canvas[data-layer=overlay]')!.toDataURL());
    const framesOf = async (change: () => void) => {
      const before = await page.evaluate(() => window.frameRequests);
      await page.evaluate(change);
      return (await page.evaluate(() => window.frameRequests)) - before;
    };
    const start = await overlay();

    expect(await framesOf(() => window.app.set({ timezone: 'Asia/Tokyo' }))).toBe(1);
    await nextFrame(page);
    expect(await overlay()).not.toBe(start);
    // An option that the page does not pass any more has its default again.
    await page.evaluate(async () => {
      const { timezone, ...others } = window.app.props;
      await window.app.set(others, false);
    });
    await nextFrame(page);
    expect(await overlay()).toBe(start);

    const setLook = async () => {
      const { theme, light, language, pl } = window.harness;
      await window.app.set({ modules: [theme(light), language(pl), ...window.studies] });
    };
    expect(await framesOf(setLook)).toBe(1);
    await expect(page.locator('[role=group]')).toHaveAttribute('lang', 'pl');
    await expect(page.locator('[role=group]')).toHaveCSS('background-color', 'rgb(255, 255, 255)');
    expect(await page.evaluate(() => window.studies.map(({ seen }) => [seen.attached, seen.cleaned]))).toEqual([
      [1, 0],
    ]);

    await page.evaluate(async () => {
      const { modules, ...others } = window.app.props;
      await window.app.set(others, false);
    });
    await expect(page.locator('[role=group]')).toHaveCSS('background-color', 'rgb(16, 17, 20)');
    expect(await page.evaluate(() => window.studies.map(({ seen }) => [seen.attached, seen.cleaned]))).toEqual([
      [1, 1],
    ]);
    expect(await calls(page)).toEqual(requests);
    expect((await seen(page)).charts).toBe(1);
  });

  test('grid={{ vertical: true }} written inline: one repaint at the start, none for later renders', async ({
    page,
  }) => {
    await countFrames(page);
    await mountLive(page, open);
    await nextFrame(page);
    const usual = await picture(page);
    const requests = await calls(page);
    /** Renders with a new object each time, as if written inline. Returns the number of frames. */
    const render = (times: number) =>
      page.evaluate(async (times) => {
        const before = window.frameRequests;
        for (let i = 0; i < times; i++) await window.app.set({ grid: { vertical: true } });
        await new Promise((resolve) => setTimeout(resolve, 100));
        return window.frameRequests - before;
      }, times);
    expect(await render(1)).toBe(1);
    await nextFrame(page);
    const start = await picture(page);
    expect(start).not.toBe(usual);
    expect(await render(100)).toBe(0);
    expect(await picture(page)).toBe(start);
    // Without the prop the lines are gone again.
    await page.evaluate(async () => {
      const { grid, ...others } = window.app.props;
      await window.app.set(others, false);
    });
    await nextFrame(page);
    expect(await picture(page)).toBe(usual);
    expect(await calls(page)).toEqual(requests);
  });

  test('a new datafeed: same canvas element, same zoom, old bars until the new page', async ({ page }) => {
    await mountLive(page, open);
    await expect(page.locator('[role=group]')).toHaveAttribute('aria-label', /1D, \d/); // the first picture has its price
    const name = await page.locator('[role=group]').getAttribute('aria-label');
    await page.locator('[role=group]').press('+');
    await nextFrame(page);
    const old = await picture(page);
    const zoom = () =>
      page.evaluate(
        () =>
          (window.app.ref.current as unknown as { viewState: { shown: { barWidth: number } } }).viewState.shown
            .barWidth,
      );
    const barWidth = await zoom();
    await page.evaluate(async () => {
      const { app, wrapper, harness } = window;
      app.canvas().dataset.kept = '';
      const bars = harness.generateBars(120, { step: 86_400_000, seed: 2 });
      const next = wrapper.feed({ pages: [new Promise((resolve) => (window.arrive = () => resolve(bars)))] });
      await app.set({ datafeed: next });
      app.feed = next;
    });
    await expect.poll(() => calls(page)).toEqual(['resolve AAPL', 'bars latest']);
    await expect(page.locator('[data-part=stale]')).toHaveText('Not live');
    await nextFrame(page);
    expect(await page.locator('[role=group]').getAttribute('aria-label')).toBe(`${name}, Not live`);
    await page.evaluate(() => window.arrive());
    await expectLive(page);
    await nextFrame(page);
    expect(await picture(page)).not.toBe(old);
    expect(await zoom()).toBe(barWidth);
    await expect(page.locator('canvas[data-kept]')).toHaveCount(1);
    expect((await seen(page)).charts).toBe(1);
  });
}
