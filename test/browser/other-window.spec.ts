// A chart in another window than the one that has loaded the library. Browsers run no frames in a hidden window, and
// report no size there, while the other one can stand on the next screen in full sight.
import { expect, test, type Page } from '@playwright/test';
import { control, expectCandles, mount, nextFrame, open } from './chart-setup.ts';

declare global {
  interface Window {
    asleep: boolean; // the window behaves as a hidden one: Playwright keeps every page visible
    failures: string[]; // also of an observer that reports without end, which Playwright does not tell
    pop: Window & typeof globalThis;
  }
}

test.beforeEach(async ({ page }) => {
  await page.addInitScript(() => {
    window.failures = [];
    window.addEventListener('error', ({ message }) => window.failures.push(message));
    const [Real, real] = [ResizeObserver, requestAnimationFrame];
    window.requestAnimationFrame = (callback) => real((time) => window.asleep || callback(time));
    window.ResizeObserver = class extends Real {
      constructor(callback: ResizeObserverCallback) {
        super((entries, self) => window.asleep || callback(entries, self));
      }
    };
  });
});

/** Opens a window without a page of its own, as `window.pop`. */
async function openWindow(page: Page): Promise<Page> {
  const popup = page.waitForEvent('popup');
  await page.evaluate(() => {
    window.pop = window.open('', '', 'width=900,height=700') as Window['pop'];
    window.pop.addEventListener('error', ({ message }) => window.failures.push(message));
  });
  return popup;
}

/** A chart that is created in `window.pop`. */
const createThere = (page: Page) =>
  page.evaluate(() => {
    const { createChart, FakeDatafeed, generateBars } = window.harness;
    const box = window.pop.document.body.appendChild(document.createElement('div'));
    box.style.cssText = 'width: 600px; height: 300px';
    const feed = new FakeDatafeed();
    feed.pages = [generateBars(120, { step: 86_400_000 })];
    const chart = createChart(box, { symbol: 'AAPL', interval: '1D', datafeed: feed });
    window.chart = { ...window.chart, box, feed, chart, canvas: () => box.querySelector('canvas')! };
  });

const emit = (page: Page, close: number) =>
  page.evaluate((close) => {
    const last = window.harness.generateBars(120, { step: 86_400_000 }).at(-1)!;
    window.chart.feed.emit({ ...last, close, high: Math.max(last.high, close), low: Math.min(last.low, close) });
  }, close);

const resize = (page: Page, width: number) =>
  page.evaluate((width) => void (window.chart.box.style.width = `${width}px`), width);

/** Device pixels of the picture for each CSS pixel of the chart, in both directions. */
const density = (page: Page) =>
  page.evaluate(() => {
    const [{ width, height }, { clientWidth, clientHeight }] = [window.chart.canvas('base'), window.chart.box];
    return [width / clientWidth, height / clientHeight];
  });

/** The one of the browser: not every one that Playwright starts has 1. */
const usual = (page: Page) => page.evaluate(() => [devicePixelRatio, devicePixelRatio]);

const legend = (page: Pick<Page, 'locator'>) => page.locator('[data-part=legend]');

const ways: [string, 'before' | 'after', (page: Page) => Promise<Page>][] = [
  [
    'created in',
    'after',
    async (page) => {
      await open(page);
      const popup = await openWindow(page);
      await page.evaluate(() => (window.asleep = true));
      await createThere(page);
      return popup;
    },
  ],
  [
    'moved into',
    'before',
    async (page) => {
      await mount(page, { width: 600, height: 300 });
      await expectCandles(page);
      const popup = await openWindow(page);
      await page.evaluate(() => {
        window.asleep = true;
        window.pop.document.body.append(window.chart.box);
      });
      return popup;
    },
  ],
];

for (const [name, order, put] of ways) {
  test(`a chart ${name} another window goes on while the first one gets no frames, and comes back ${order} that closes`, async ({
    page,
  }) => {
    const popup = await put(page);
    for (const [close, width] of [
      [101, 600],
      [150, 400],
    ] as const) {
      await resize(page, width);
      await emit(page, close);
      await expect(legend(popup)).toContainText(new RegExp(`C(lose)?\\s${close}\\.00`));
      await expect.poll(() => density(page)).toEqual(await usual(page));
    }
    expect(await page.evaluate(() => window.chart.chart.state.live)).toBe(true);

    // No price comes, and a window that closes reports nothing.
    await page.evaluate(async (order) => {
      window.asleep = false;
      window.chart.box.style.width = '500px';
      if (order === 'after') {
        window.pop.close();
        await new Promise((resolve) => setTimeout(resolve, 500));
      }
      document.body.append(window.chart.box);
      window.pop.close();
    }, order);
    await expect.poll(() => density(page)).toEqual(await usual(page));
    await emit(page, 102);
    await expect(legend(page)).toContainText(/Close\s102\.00/);
    expect(await page.evaluate(() => window.failures)).toEqual([]);
  });
}

test('a moved chart has the density of the screen where it stands, also before the next price', async ({ page }) => {
  await mount(page, { width: 600, height: 300 });
  await expectCandles(page);
  await openWindow(page);
  const change = (ratio: number) =>
    page.evaluate((ratio) => {
      Object.defineProperty(window.pop, 'devicePixelRatio', { value: ratio, configurable: true });
      window.pop.dispatchEvent(new Event('density'));
    }, ratio);
  await page.evaluate(() => {
    const { pop } = window;
    pop.matchMedia = (query: string) =>
      ({
        matches: query.includes('contrast'),
        addEventListener: (_type: string, listener: EventListener) => pop.addEventListener('density', listener),
        removeEventListener: (_type: string, listener: EventListener) => pop.removeEventListener('density', listener),
      }) as unknown as MediaQueryList;
  });
  await change(2);
  await page.evaluate(() => {
    window.pop.document.body.append(window.chart.box);
    window.chart.box.style.width = '500px';
  });
  await expect.poll(() => density(page)).toEqual([2, 2]);
  await change(3);
  await expect.poll(() => density(page)).toEqual([3, 3]);
  // The same event stands for a change of the contrast, and more of it gives a border the color of the focus.
  const [border, ring] = await page.evaluate(() => {
    const { style } = window.chart.box.firstElementChild as HTMLElement;
    return ['border', 'ring'].map((name) => style.getPropertyValue(`--candlespan-${name}`));
  });
  expect(border).toBe(ring);
  expect(await page.evaluate(() => window.failures)).toEqual([]);
});

test('a chart whose window is gone goes on, and is whole again where the page puts it next', async ({ page }) => {
  await mount(page, { width: 600, height: 300 });
  await expectCandles(page);
  await page.evaluate(() => {
    const frame = document.body.appendChild(document.createElement('iframe'));
    Object.assign(window, { frame });
    frame.contentDocument!.body.append(window.chart.box);
  });
  await emit(page, 101);
  await expect(page.frameLocator('iframe').locator('[data-part=legend]')).toContainText(/Close\s101\.00/);
  await emit(page, 102); // its frame never comes
  await page.evaluate(() => (window as unknown as { frame: Element }).frame.remove());
  await emit(page, 103);
  await expect
    .poll(() => page.evaluate(() => window.chart.box.querySelector('[data-part=legend]')!.textContent))
    .toMatch(/Close\s103\.00/);
  await page.evaluate(() => void document.body.append(window.chart.box));
  await resize(page, 400);
  await emit(page, 104);
  await expect(legend(page)).toContainText(/Close\s104\.00/);
  await expect.poll(() => density(page)).toEqual(await usual(page));
  expect(await page.evaluate(() => window.failures)).toEqual([]);
});

test('a chart whose window is gone while its legend is faded can still get other symbols', async ({ page }) => {
  await mount(page, { width: 600, height: 300 });
  await expectCandles(page);
  // Scaled by hand and up, so that candles get under the text.
  await control(page, 'scalePrice', 0.9);
  await control(page, 'panBy', 0, -80);
  await control(page, 'setCrosshair', { x: 500, y: 250 });
  await nextFrame(page);
  await expect.poll(() => legend(page).evaluate(({ style }) => style.opacity)).toBe('0.6');
  const requested = await page.evaluate(() => {
    const frame = document.body.appendChild(document.createElement('iframe'));
    frame.contentDocument!.body.append(window.chart.box);
    frame.remove();
    const { chart, feed } = window.chart;
    const before = feed.calls.length;
    feed.info = { ...feed.info, name: 'Tesla' };
    feed.pages = [window.harness.generateBars(120, { step: 86_400_000 })];
    for (const symbol of ['MSFT', 'TSLA']) {
      chart.update({ symbol });
    }
    document.body.append(window.chart.box);
    return feed.calls.slice(before).filter((call) => call.startsWith('resolve'));
  });
  expect(requested).toEqual(['resolve MSFT', 'resolve TSLA']);
  await expect(legend(page)).toContainText(/Tesla.*Close/);
  await expect.poll(() => legend(page).evaluate(({ style }) => style.opacity)).toBe('');
  expect(await page.evaluate(() => window.failures)).toEqual([]);
});

test('a chart in a window that has loaded again does not wait for a frame of the page before', async ({ page }) => {
  await page.route('**/empty.html', (route) => route.fulfill({ contentType: 'text/html', body: '<!doctype html>' }));
  await open(page);
  await page.evaluate(async () => {
    const frame = document.createElement('iframe');
    frame.src = '/empty.html';
    const loaded = new Promise((resolve) => frame.addEventListener('load', resolve, { once: true }));
    document.body.append(frame);
    await loaded;
    window.pop = frame.contentWindow as Window['pop'];
  });
  await createThere(page);
  const shown = legend(page.frameLocator('iframe'));
  await emit(page, 101);
  await expect(shown).toContainText(/Close\s101\.00/);
  await page.evaluate(async () => {
    const { pop, chart, harness } = window;
    // The last moment for a price: its frame never comes.
    pop.addEventListener('pagehide', () => chart.feed.emit(harness.generateBars(120, { step: 86_400_000 }).at(-1)!));
    const loaded = new Promise((resolve) => pop.frameElement!.addEventListener('load', resolve, { once: true }));
    pop.location.reload();
    await loaded;
  });
  await createThere(page);
  for (const close of [120, 150]) {
    await emit(page, close);
    await expect(shown).toContainText(new RegExp(`C(lose)?\\s${close}\\.00`));
  }
  expect(await page.evaluate(() => window.failures)).toEqual([]);
});
