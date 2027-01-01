import { expect, test } from '@playwright/test';
import {
  colored,
  confirmLive,
  control,
  expectCandles,
  firstHistory,
  mount,
  nextFrame,
  open,
  recordTexts,
} from './chart-setup.ts';
import { layout } from './input-setup.ts';

test('an interval update loads the new interval and clears the old bars', async ({ page }) => {
  await mount(page);
  await expectCandles(page);
  const requested = await page.evaluate(async () => {
    const { feed, chart } = window.chart;
    const intervals: string[] = [];
    feed.getBars = (request: { before?: number; interval?: string }) => {
      intervals.push(request.interval!);
      return new Promise(() => {});
    };
    chart.update({ interval: '1h' });
    await new Promise(requestAnimationFrame);
    await new Promise(requestAnimationFrame);
    return intervals;
  });
  expect(requested).toEqual(['1h']);
  await expect(page.locator('[data-part=legend]')).toHaveText('AAPL · 1h');
  expect((await colored(page, '#00ff00')) + (await colored(page, '#ff0000'))).toBe(0);
});

test("the axis uses the symbol's timezone", async ({ page }) => {
  await recordTexts(page);
  const dayLabel = async (timezone: string) => {
    await mount(page, { step: 3_600_000, info: { timezone }, chart: { interval: '1h' } });
    await expectCandles(page);
    return page.evaluate(
      () => (window as unknown as { texts: { text: string; x: number }[] }).texts.find((t) => t.text === '5')!.x,
    );
  };
  // Midnight in Tokyo comes 9 bars of 8 px earlier than midnight UTC.
  expect((await dayLabel('Etc/UTC')) - (await dayLabel('Asia/Tokyo'))).toBeCloseTo(9 * 8, 5);
});

test('the legend shows the bar under the crosshair', async ({ page }) => {
  await mount(page);
  await expectCandles(page);
  const legend = page.locator('[data-part=legend]');
  const [hovered, last] = await page.evaluate(() => {
    const bars = window.harness.generateBars(120, { step: 86_400_000 });
    return [bars.at(-11)!.close.toFixed(2), bars.at(-1)!.close.toFixed(2)];
  });
  // The last bar is centered 5.5 bars of 8 px before the price axis.
  await control(page, 'setCrosshair', { x: (await layout(page)).width - 44 - 10 * 8, y: 100 });
  await expect(legend).toContainText(`Close ${hovered}`);
  await control(page, 'setCrosshair', null);
  await expect(legend).toContainText(`Close ${last}`);
});

test('a crosshair move does not redraw the base layer', async ({ page }) => {
  await page.addInitScript(() => {
    const original = CanvasRenderingContext2D.prototype.drawImage as (...args: unknown[]) => void;
    Object.assign(window, { copies: 0 });
    CanvasRenderingContext2D.prototype.drawImage = function (this: CanvasRenderingContext2D, ...args: unknown[]) {
      (window as unknown as { copies: number }).copies++;
      original.apply(this, args);
    };
  });
  await mount(page);
  await expectCandles(page);
  await firstHistory(page);
  const copies = () => page.evaluate(() => (window as unknown as { copies: number }).copies);
  const before = await copies();
  await control(page, 'setCrosshair', { x: 300, y: 100 });
  await control(page, 'setCrosshair', { x: 320, y: 120 });
  expect(await copies()).toBe(before);
});

test('a scrolled-back view stays still when a bar arrives', async ({ page }) => {
  await mount(page);
  await expectCandles(page);
  await confirmLive(page);
  await control(page, 'panBy', 300, 0);
  const picture = () => page.evaluate(() => window.chart.canvas('base').toDataURL());
  const before = await picture();
  // The same prices as the last bar, so the last-price line stays where it is.
  await page.evaluate(() => {
    const last = window.harness.generateBars(120, { step: 86_400_000 }).at(-1)!;
    window.chart.feed.emit({ ...last, time: last.time + 86_400_000 });
  });
  await nextFrame(page);
  expect(await picture()).toBe(before);
});

test('a repair that replaces the bars under a scrolled-back view shows bars that belong together', async ({ page }) => {
  await mount(page);
  await expectCandles(page);
  await confirmLive(page);
  await control(page, 'panBy', 480, 0);
  await page.evaluate(() => {
    const { feed } = window.chart;
    const all = window.harness.generateBars(2200, { step: 86_400_000 });
    // 20 pages of 50 bars do not reach the 120 loaded ones.
    feed.getBars = async ({ before = Infinity }: { before?: number }) =>
      all.filter((bar) => bar.time < before).slice(-50);
    feed.reconnect();
  });
  await expect(page.getByText('Not live')).toHaveCount(0);
  await nextFrame(page);
  const result = await page.evaluate(async () => {
    type Inside = {
      loader: { bars: readonly { time: number }[] };
      viewState: { shown: { rightOffset: number } };
      controls: { zoomBy(x: number, factor: number): void };
    };
    const { chart, canvas, errors } = window.chart;
    const inside = chart as unknown as Inside;
    const all = window.harness.generateBars(2200, { step: 86_400_000 });
    const frames = async (count: number) => {
      for (let i = 0; i < count; i++) {
        await new Promise(requestAnimationFrame);
      }
    };
    // Older pages come one after the other, until the view has some to spare.
    for (let length = 0; length !== inside.loader.bars.length; await frames(5)) {
      length = inside.loader.bars.length;
    }
    const { bars } = inside.loader;
    // The same bars and the same view in a new chart.
    const other = window.harness.mount({ pages: [all.slice(-bars.length)] });
    while (!other.box.textContent!.includes('Close\u00a0')) {
      await frames(1);
    }
    await frames(5);
    const fresh = other.chart as unknown as Inside;
    fresh.viewState.shown = { ...inside.viewState.shown };
    fresh.controls.zoomBy(0, 1);
    await frames(2);
    return {
      errors: errors.length,
      holes: bars.filter((bar, i) => bar.time !== all[2200 - bars.length + i]!.time).length,
      loaded: bars.length,
      offset: inside.viewState.shown.rightOffset,
      same: (['base', 'overlay'] as const).map(
        (layer) => canvas(layer).toDataURL() === other.canvas(layer).toDataURL(),
      ),
    };
  });
  expect(result).toMatchObject({ errors: 0, holes: 0, same: [true, true] });
  expect(result.loaded).toBeGreaterThan(1000); // older ones came on demand
  expect(result.offset).toBeLessThan(-900); // still in the past, not thrown to the newest bar
});

test('destroy stops listening to the renderer, and ends what is left when one part cannot be ended', async ({
  page,
}) => {
  await open(page);
  const result = await page.evaluate(() => {
    const callbacks = new Set<() => void>();
    const box = document.body.appendChild(document.createElement('div'));
    const chart = new window.harness.ChartView(
      box,
      { symbol: 'AAPL', interval: '1D', datafeed: new window.harness.FakeDatafeed() },
      {
        renderer: {
          draw() {},
          onRestore(callback) {
            callbacks.add(callback);
            return () => void callbacks.delete(callback);
          },
        },
        frames: { request() {}, cancel() {} },
        now: Date.now,
        clock: { after: () => () => {} },
        unstored: new WeakMap(),
        reports: { hold: (run: () => void) => run() } as never,
        attachInput: () => ({ detach() {}, refresh() {} }),
        createLoader: () => ({
          bars: [],
          symbol: null,
          complete: false,
          olderFailed: false,
          load() {},
          reload() {},
          needOlder() {},
          dropOldest() {},
          retry() {},
          destroy: () => {
            throw new Error('no');
          },
        }),
      },
    );
    const before = callbacks.size;
    chart.destroy();
    return [before, callbacks.size, box.childElementCount];
  });
  expect(result).toEqual([1, 0, 0]);
});

test('a theme update restyles the DOM parts', async ({ page }) => {
  await mount(page);
  const style = () =>
    page.locator('[data-part=legend]').evaluate((legend) => {
      const root = legend.parentElement!.parentElement!;
      return [getComputedStyle(legend).color, getComputedStyle(root).backgroundColor];
    });
  expect(await style()).toEqual(['rgb(189, 189, 189)', 'rgb(0, 0, 0)']);
  await page.evaluate(() => window.chart.setLook({ theme: 'light' }));
  expect(await style()).toEqual(['rgb(86, 86, 91)', 'rgb(255, 255, 255)']);
});

test('follows a devicePixelRatio change without a size change', async ({ page }) => {
  // As in Safari: no device-pixel box, so only matchMedia tells.
  await page.addInitScript(() => {
    Object.defineProperty(ResizeObserverEntry.prototype, 'devicePixelContentBoxSize', { get: () => undefined });
    const listeners = new Map<EventListener, string>();
    Object.assign(window, { listeners });
    window.matchMedia = (query) =>
      ({
        addEventListener: (_type: string, listener: EventListener) => void listeners.set(listener, query),
        removeEventListener: (_type: string, listener: EventListener) => void listeners.delete(listener),
      }) as unknown as MediaQueryList;
  });
  await mount(page);
  await expectCandles(page);
  const change = (ratio: number) =>
    page.evaluate((ratio) => {
      Object.defineProperty(window, 'devicePixelRatio', { value: ratio, configurable: true });
      const { listeners } = window as unknown as { listeners: Map<EventListener, string> };
      for (const listener of [...listeners.keys()]) {
        listener(new Event('change'));
      }
    }, ratio);
  const queries = () =>
    page.evaluate(() => [...(window as unknown as { listeners: Map<unknown, string> }).listeners.values()]);
  const width = () => page.evaluate(() => window.chart.canvas('base').width);
  for (const ratio of [3, 2]) {
    await change(ratio);
    await expect.poll(width).toBe(800 * ratio);
    expect((await queries()).filter((query) => query.includes('resolution'))).toEqual([`(resolution: ${ratio}dppx)`]);
  }
  await page.evaluate(() => window.chart.chart.destroy());
  // Also not the one about contrast.
  expect(await queries()).toEqual([]);
});

test('a right-to-left page does not reorder prices', async ({ page }) => {
  const picture = async (dir: string) => {
    await open(page);
    await page.evaluate((dir) => {
      document.documentElement.dir = dir;
      window.chart = window.harness.mount({ priceOffset: -200 });
    }, dir);
    await expectCandles(page);
    await nextFrame(page);
    return page.evaluate(() => ({
      overlay: window.chart.canvas('overlay').toDataURL(),
      direction: getComputedStyle(window.chart.canvas('overlay')).direction,
    }));
  };
  const ltr = await picture('ltr');
  const rtl = await picture('rtl');
  expect(rtl.direction).toBe('ltr');
  expect(rtl.overlay === ltr.overlay).toBe(true);
});

test('tags and the stale mark are readable', async ({ page }) => {
  await page.addInitScript(() => {
    const colors: Record<string, string> = {};
    Object.assign(window, { colors });
    const original = CanvasRenderingContext2D.prototype.fillText;
    CanvasRenderingContext2D.prototype.fillText = function (text, x, y) {
      colors[text] = String(this.fillStyle);
      original.call(this, text, x, y);
    };
  });
  await open(page);
  const ratios = await page.evaluate(() => {
    const luminance = (hex: string) => {
      const [r, g, b] = [1, 3, 5]
        .map((i) => parseInt(hex.slice(i, i + 2), 16) / 255)
        .map((c) => (c <= 0.04045 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4));
      return 0.2126 * r! + 0.7152 * g! + 0.0722 * b!;
    };
    const contrast = (a: string, b: string) => {
      const [low, high] = [luminance(a), luminance(b)].sort((x, y) => x - y);
      return (high! + 0.05) / (low! + 0.05);
    };
    const { dark, light } = window.harness;
    return [
      contrast('#ffffff', window.harness.STALE_CSS),
      ...[dark, light].flatMap((theme) => [
        contrast(theme.background, theme.up),
        contrast(theme.background, theme.down),
      ]),
    ];
  });
  for (const ratio of ratios) {
    expect(ratio).toBeGreaterThanOrEqual(4.5);
  }

  // The stale tag has white text in both themes: a dark background color on gray is unreadable.
  await mount(page, { theme: 'dark' });
  await expect(page.locator('[data-part=legend]')).toContainText('C');
  await page.evaluate(() => window.chart.feed.disconnect());
  await nextFrame(page);
  const color = await page.evaluate(() => {
    const last = window.harness.generateBars(120, { step: 86_400_000 }).at(-1)!;
    return (window as unknown as { colors: Record<string, string> }).colors[last.close.toFixed(2)];
  });
  expect(color).toBe('#ffffff');
});

test('a chart without a height says so in the console, once, and not while it is hidden', async ({ page }) => {
  const warnings: string[] = [];
  page.on('console', (message) => message.text().startsWith('candlespan: ') && warnings.push(message.text()));
  await mount(page, { hidden: true });
  const legend = page.locator('[data-part=legend]');
  await expect(legend).toContainText('C');
  await nextFrame(page);
  expect(warnings).toEqual([]);
  await page.evaluate(() => Object.assign(window.chart.box.style, { display: '', height: '', minHeight: '300px' }));
  await expect.poll(() => warnings).toEqual([expect.stringContaining('the chart has no height')]);
  await page.evaluate(() => (window.chart.box.style.width = '500px'));
  await nextFrame(page);
  await page.evaluate(() => (window.chart.box.style.height = '300px'));
  await expectCandles(page);
  // A panel that was open and is closed now.
  await page.evaluate(() => (window.chart.box.style.height = '0'));
  await nextFrame(page);
  expect(warnings).toHaveLength(1);
});
