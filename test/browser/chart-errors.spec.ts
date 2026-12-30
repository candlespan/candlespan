import { expect, test, type Page } from '@playwright/test';
import {
  colored,
  confirmLive,
  control,
  expectCandles,
  exposeContext,
  loseContext,
  mount,
  nextFrame,
  noWebGl,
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
      if (zoom) controls.zoomBy(0, 2);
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
      if (zoom) (chart as unknown as { controls: { zoomBy(x: number, factor: number): void } }).controls.zoomBy(0, 2);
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
      if ((window as unknown as { breakDraw?: boolean }).breakDraw) throw new Error('boom');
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

const contextLost =
  'Cannot draw the chart: the browser lost its graphics context. If the chart does not come back, reload the page';

test('a lost context says so once, and a restore brings the chart back', async ({ page }) => {
  await exposeContext(page);
  await mount(page);
  await expectCandles(page);
  await confirmLive(page);
  await nextFrame(page);
  const before = await shown(page);

  // Short, and nothing changes meanwhile: the picture is still right.
  await loseContext(page);
  expect(await shown(page)).toEqual(before);
  await restoreContext(page);
  await nextFrame(page);
  expect(await shown(page)).toEqual(before);

  for (const errors of [['render-failed'], ['render-failed', 'render-failed']]) {
    await loseContext(page);
    for (let i = 0; i < 5; i++) {
      await confirmLive(page);
      await nextFrame(page);
    }
    expect(await shown(page)).toEqual({ painted: [false, false], legend: '', message: contextLost, errors });
    await restoreContext(page);
    await expectCandles(page);
    await nextFrame(page);
    expect(await shown(page)).toEqual({ ...before, errors });
  }
});

test('a chart that is created while the context is lost appears after the restore', async ({ page }) => {
  await exposeContext(page);
  await page.addInitScript(() => {
    for (const { prototype } of [HTMLCanvasElement, OffscreenCanvas as unknown as typeof HTMLCanvasElement]) {
      const original = prototype.getContext;
      prototype.getContext = function (this: HTMLCanvasElement, ...args: Parameters<typeof original>) {
        if (args[0] !== 'webgl2') return original.apply(this, args);
        const context = original.apply(this, args) as WebGL2RenderingContext;
        const extension = context.getExtension('WEBGL_lose_context')!;
        Object.assign(window, { restore: () => extension.restoreContext() });
        extension.loseContext();
        return context;
      } as typeof original;
    }
  });
  await mount(page);
  await expect.poll(() => shown(page)).toMatchObject({ message: contextLost, errors: ['render-failed'] });
  // The event that allows a restore can come later than the loss, and before it a restore does nothing.
  await expect(async () => {
    await page.evaluate(() => (window as unknown as { restore(): void }).restore());
    await expect.poll(() => colored(page, '#00ff00'), { timeout: 1000 }).toBeGreaterThan(0);
  }).toPass({ timeout: 15_000 });
  expect(await shown(page)).toMatchObject({ message: '', errors: ['render-failed'] });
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
      for (let i = 0; i < 2; i++) await new Promise(requestAnimationFrame);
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
      if (broken.now && kind === 'crosshair') throw new Error('boom');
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

test('a shader that does not link is an error and not a chart without candles', async ({ page }) => {
  await page.addInitScript(() => {
    const original = WebGL2RenderingContext.prototype.shaderSource;
    WebGL2RenderingContext.prototype.shaderSource = function (shader, source) {
      original.call(this, shader, source.replace('void main', 'broken main'));
    };
  });
  await mount(page);
  await page.waitForFunction(() => window.chart.feed.handlers.length);
  await nextFrame(page);
  expect(await shown(page)).toEqual({
    painted: [false, false],
    legend: '',
    message: 'Cannot draw the chart: the graphics driver rejected the shader',
    errors: ['render-failed'],
  });
});

test('without WebGL2 onError can already use the chart', async ({ page }) => {
  await noWebGl(page);
  await open(page);
  const result = await page.evaluate(async () => {
    const { createChart, FakeDatafeed } = window.harness;
    const box = document.body.appendChild(document.createElement('div'));
    const codes: string[] = [];
    const create = (onError: (error: Error) => void) =>
      createChart(box, { symbol: 'A', interval: '1D', datafeed: new FakeDatafeed(), onError });
    const chart = create((error) => {
      chart.destroy();
      codes.push((error as InstanceType<typeof window.harness.ChartError>).code);
    });
    create(() => codes.push('after destroy')).destroy();
    await new Promise((resolve) => setTimeout(resolve, 50));
    return { codes, left: box.childNodes.length };
  });
  expect(result).toEqual({ codes: ['webgl-unavailable'], left: 0 });
});

for (const webgl of [true, false]) {
  test(`createChart without an element throws and asks for no prices, ${webgl ? 'with' : 'without'} WebGL2`, async ({
    page,
  }) => {
    if (!webgl) await noWebGl(page);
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
}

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
