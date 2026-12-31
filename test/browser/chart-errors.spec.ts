import { expect, test, type Page } from '@playwright/test';
import {
  breakShader,
  colored,
  confirmLive,
  control,
  expectCandles,
  exposeContext,
  loseContext,
  mount,
  nextFrame,
  open,
  restoreContext,
} from './chart-setup.ts';

const picture = (page: Page) => page.evaluate(() => window.chart.canvas('base').toDataURL());

test('zooming on "No data" leaves a new listing following its newest bars', async ({ page }) => {
  const run = async (zoom: boolean) => {
    await mount(page, { pages: [[]] });
    await expect(page.locator('[data-part=message]')).toContainText('No data');
    await page.waitForFunction(() => window.chart.feed.handlers.length);
    await page.evaluate((zoom) => {
      const { controls } = window.chart.chart as unknown as { controls: { zoomBy(x: number, factor: number): void } };
      if (zoom) {
        controls.zoomBy(0, 2);
      }
      for (const [day, open, close] of [
        [1, 10, 11],
        [2, 11, 12],
        [3, 12, 9],
      ] as const) {
        window.chart.feed.emit({ time: Date.UTC(2026, 0, day), open, high: 13, low: 8, close });
      }
    }, zoom);
    await nextFrame(page);
    await expectCandles(page);
    return picture(page);
  };
  expect((await run(true)) === (await run(false))).toBe(true);
});

test('zooming while a symbol loads changes nothing', async ({ page }) => {
  const run = async (zoom: boolean) => {
    await mount(page);
    await expectCandles(page);
    await page.evaluate((zoom) => {
      const { chart, feed } = window.chart;
      let load!: () => void;
      feed.pages = [
        new Promise((resolve) => {
          load = () => resolve(window.harness.generateBars(120, { step: 86_400_000, seed: 7 }));
        }),
      ];
      chart.update({ symbol: 'MSFT' });
      if (zoom) {
        (chart as unknown as { controls: { zoomBy(x: number, factor: number): void } }).controls.zoomBy(0, 2);
      }
      load();
    }, zoom);
    await expect(page.locator('[data-part=legend]')).toContainText('C');
    await nextFrame(page);
    await expectCandles(page);
    return picture(page);
  };
  expect((await run(true)) === (await run(false))).toBe(true);
});

/** Collects what reaches the page as uncaught, and what the chart logs. */
function watch(page: Page) {
  const uncaught: string[] = [];
  const logged: string[] = [];
  page.on('pageerror', (error) => uncaught.push(error.message));
  page.on('console', (message) => void (message.type() === 'error' && logged.push(message.text())));
  return { uncaught, logged };
}

test('a throwing onError does not stop the density watch', async ({ page }) => {
  await page.addInitScript(() => {
    Object.defineProperty(ResizeObserverEntry.prototype, 'devicePixelContentBoxSize', { get: () => undefined });
    const listeners = new Set<EventListener>();
    Object.assign(window, { listeners });
    window.matchMedia = () =>
      ({
        addEventListener: (_type: string, listener: EventListener) => void listeners.add(listener),
        removeEventListener: (_type: string, listener: EventListener) => void listeners.delete(listener),
      }) as unknown as MediaQueryList;
    const original = CanvasRenderingContext2D.prototype.drawImage as (...args: unknown[]) => void;
    CanvasRenderingContext2D.prototype.drawImage = function (this: CanvasRenderingContext2D, ...args: unknown[]) {
      if ((window as unknown as { breakDraw?: boolean }).breakDraw) {
        throw new Error('boom');
      }
      original.apply(this, args);
    };
  });
  const { uncaught, logged } = watch(page);
  await open(page);
  await page.evaluate(() => {
    window.chart = window.harness.mount({
      chart: {
        onError: () => {
          throw new Error('host bug');
        },
      },
    });
  });
  await expectCandles(page);
  const listeners = await page.evaluate(() => {
    const { listeners } = window as unknown as { listeners: Set<EventListener> };
    Object.assign(window, { breakDraw: true });
    Object.defineProperty(window, 'devicePixelRatio', { value: 3, configurable: true });
    for (const listener of [...listeners]) {
      listeners.delete(listener); // once: true
      listener(new Event('change'));
    }
    return listeners.size;
  });
  expect(listeners).toBe(1);
  await expect.poll(() => logged.join('\n')).toContain('onError');
  expect(uncaught).toEqual([]);
});

test('a throwing onError does not escape from loader errors', async ({ page }) => {
  const { uncaught, logged } = watch(page);
  await open(page);
  await page.evaluate(() => {
    const onError = () => {
      throw new Error('host bug');
    };
    window.chart = window.harness.mount({ chart: { onError } });
    window.charts = [window.harness.mount({ unknownSymbol: true, chart: { onError } })];
  });
  await expectCandles(page);
  await page.waitForFunction(() => window.chart.feed.handlers.length);
  const thrown = await page.evaluate(() => {
    try {
      window.chart.feed.emit({ time: NaN, open: 1, high: 1, low: 1, close: 1 });
      return null;
    } catch (error) {
      return String(error);
    }
  });
  expect(thrown).toBe(null);
  await expect.poll(() => logged.filter((line) => line.includes('onError')).length).toBeGreaterThanOrEqual(2);
  expect(uncaught).toEqual([]);
});

const shown = (page: Page) =>
  page.evaluate(() => ({
    painted: (['base', 'overlay'] as const).map((layer) => window.harness.painted(window.chart.canvas(layer)) > 0),
    legend: window.chart.box.querySelector('[data-part=legend]')!.textContent,
    message: window.chart.box.querySelector<HTMLElement>('[data-part=message] div')!.textContent,
    errors: window.chart.errors.map((error) => error.code),
  }));

test('while the context is lost the chart goes on without it, and after the restore with it', async ({ page }) => {
  await exposeContext(page);
  await mount(page);
  await expectCandles(page);
  await confirmLive(page);
  await nextFrame(page);
  const before = await shown(page);
  const withWebGl = await picture(page);
  // Without WebGL the picture is the same, so only the calls tell which of the two has drawn it.
  await page.evaluate(() => {
    const { sharedContext: gl } = window as unknown as { sharedContext: WebGL2RenderingContext };
    const { clear } = gl;
    const counted = Object.assign(window, { clears: 0 });
    gl.clear = (mask) => {
      counted.clears++;
      clear.call(gl, mask);
    };
  });
  const clears = () => page.evaluate(() => (window as unknown as { clears: number }).clears);
  for (let i = 0; i < 2; i++) {
    await loseContext(page);
    // Whatever is still there would not be a new picture.
    await page.evaluate(() => void window.chart.canvas('base').width++);
    await confirmLive(page);
    await nextFrame(page);
    expect(await shown(page)).toEqual(before);
    expect(await colored(page, '#00ff00')).toBeGreaterThan(0);
    const without = await clears();
    await restoreContext(page);
    await nextFrame(page);
    expect(await clears()).toBeGreaterThan(without);
    expect(await shown(page)).toEqual(before);
    expect((await picture(page)) === withWebGl).toBe(true);
  }
});

test('a chart that is created while the context is lost is drawn at once', async ({ page }) => {
  await page.addInitScript(() => {
    for (const { prototype } of [HTMLCanvasElement, OffscreenCanvas as unknown as typeof HTMLCanvasElement]) {
      const original = prototype.getContext;
      prototype.getContext = function (this: HTMLCanvasElement, ...args: Parameters<typeof original>) {
        const context = original.apply(this, args);
        if (args[0] === 'webgl2') {
          (context as WebGL2RenderingContext).getExtension('WEBGL_lose_context')!.loseContext();
        }
        return context;
      } as typeof original;
    }
  });
  await mount(page);
  await expectCandles(page);
  expect(await shown(page)).toMatchObject({ painted: [true, true], message: '', errors: [] });
});

test('another symbol takes the message of a failed draw back, also in a chart that is hidden', async ({ page }) => {
  await mount(page);
  await expectCandles(page);
  const messages = await page.evaluate(async () => {
    const { chart, box, feed } = window.chart;
    const { baseLayer } = (chart as unknown as { picture: { baseLayer: { draw(): void } } }).picture;
    baseLayer.draw = () => {
      throw new Error('boom');
    };
    const frames = async () => {
      for (let i = 0; i < 2; i++) {
        await new Promise(requestAnimationFrame);
      }
    };
    const text = () => box.querySelector('[data-part=message] > div')!.textContent;
    chart.update({ timezone: 'Asia/Tokyo' });
    await frames();
    const failed = text();
    box.style.display = 'none';
    await frames();
    feed.pages = [new Promise(() => {})];
    chart.update({ symbol: 'MSFT' });
    await frames();
    return [failed, text()];
  });
  expect(messages).toEqual(['Cannot draw the chart: boom', 'Loading']);
});

test('after a draw that failed in the overlay the next move of the crosshair brings the candles back too', async ({
  page,
}) => {
  await mount(page);
  await expectCandles(page);
  await page.evaluate(() => {
    const broken = { now: true };
    Object.assign(window, { broken });
    const format = (_: number, kind: 'tick' | 'crosshair') => {
      if (broken.now && kind === 'crosshair') {
        throw new Error('boom');
      }
      return kind;
    };
    window.chart.chart.update({ timeAxis: { format } });
  });
  await nextFrame(page);
  await control(page, 'setCrosshair', { x: 300, y: 200 });
  expect(await shown(page)).toMatchObject({ painted: [false, false], message: 'Cannot draw the chart: boom' });
  await page.evaluate(() => Object.assign((window as unknown as { broken: object }).broken, { now: false }));
  await control(page, 'setCrosshair', { x: 310, y: 200 });
  expect(await shown(page)).toMatchObject({ painted: [true, true], message: '' });
});

test('a driver that rejects the shaders: the chart is drawn without them', async ({ page }) => {
  await breakShader(page, 'void main');
  await mount(page);
  await expectCandles(page);
  expect(await shown(page)).toMatchObject({ painted: [true, true], message: '', errors: [] });
});

test('onError can already use the chart, also for an error that is there at once', async ({ page }) => {
  await open(page);
  const result = await page.evaluate(async () => {
    const { createChart, FakeDatafeed } = window.harness;
    const box = document.body.appendChild(document.createElement('div'));
    const codes: string[] = [];
    const create = (onError: (error: Error) => void) =>
      createChart(box, { symbol: 'A', interval: '1D', datafeed: new FakeDatafeed(), saved: 'junk' as never, onError });
    const chart = create((error) => {
      chart.destroy();
      codes.push((error as InstanceType<typeof window.harness.ChartError>).code);
    });
    create(() => codes.push('after destroy')).destroy();
    await new Promise((resolve) => setTimeout(resolve, 50));
    return { codes, left: box.childNodes.length };
  });
  expect(result).toEqual({ codes: ['invalid-data'], left: 0 });
});

test('createChart without an element throws and asks for no prices', async ({ page }) => {
  await open(page);
  const result = await page.evaluate(async () => {
    const { createChart, FakeDatafeed } = window.harness;
    const datafeed = new FakeDatafeed();
    let thrown: unknown;
    try {
      createChart(document.getElementById('chrat')!, { symbol: 'A', interval: '1D', datafeed, onError() {} });
    } catch (error) {
      thrown = error;
    }
    await new Promise((resolve) => setTimeout(resolve, 50));
    return { thrown: String(thrown), calls: datafeed.calls };
  });
  expect(result).toEqual({ thrown: 'TypeError: createChart needs an element to put the chart in', calls: [] });
});

test('createChart says what it needs, and does not fail somewhere inside', async ({ page }) => {
  await open(page);
  const thrown = await page.evaluate(() => {
    const { createChart, FakeDatafeed } = window.harness;
    const options = { symbol: 'A', interval: '1D', datafeed: new FakeDatafeed() };
    const box = document.createElement('div');
    // A selector, a ref of React, what jQuery gives, and no options.
    return [['#chart', options], [{ current: box }, options], [[box], options], [box]].map((given) => {
      try {
        createChart(...(given as unknown as Parameters<typeof createChart>));
        return 'nothing';
      } catch (error) {
        return String(error);
      }
    });
  });
  const element = 'TypeError: createChart needs an element to put the chart in';
  expect(thrown).toEqual([element, element, element, 'TypeError: The options have to be an object']);
});

for (const interval of ['1d', '1.5h'] as const) {
  test(`the interval ${interval} that a datafeed offers is refused at the call`, async ({ page }) => {
    await open(page);
    const result = await page.evaluate((interval) => {
      const box = document.createElement('div');
      const datafeed = new window.harness.FakeDatafeed();
      const wrong = interval as '1D';
      datafeed.info.intervals = [wrong];
      try {
        window.harness.createChart(box, { symbol: 'A', interval: wrong, datafeed });
        return 'nothing';
      } catch (error) {
        return `${error}, ${datafeed.calls.length} calls, ${box.childNodes.length} nodes`;
      }
    }, interval);
    expect(result).toMatch(/^RangeError: Invalid interval: "1.*"1h" or "1D", 0 calls, 0 nodes$/);
  });
}

test('a symbol whose name is a number: the chart says that the data is at fault, and onError why', async ({ page }) => {
  await open(page);
  await page.evaluate(() => void (window.chart = window.harness.mount({ info: { name: 700 as unknown as string } })));
  await expect(page.locator('[data-part=message] div').first()).toHaveText('The data could not be read');
  const seen = await page.evaluate(() => {
    const { chart, errors } = window.chart;
    return [chart.state.status, ...errors.map(({ code, message }) => `${code}: ${message}`)];
  });
  expect(seen).toEqual(['failed', 'invalid-data: name must be a string, got number']);
});
