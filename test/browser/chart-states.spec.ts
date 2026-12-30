import { expect, test, type Page } from '@playwright/test';
import {
  colored,
  countFrames,
  expectCandles,
  exposeContext,
  firstHistory,
  loseContext,
  mount,
  nextFrame,
  open,
  restoreContext,
} from './chart-setup.ts';

const gray = '#5f6470';

test('messages', async ({ page }) => {
  const message = page.locator('[data-part=message]');
  const retry = page.getByRole('button', { name: 'Retry' });

  await mount(page, { pages: ['pending'] });
  await expect(message).toContainText('Loading');
  await expect(retry).toBeHidden();

  await mount(page, { pages: [[]] });
  await expect(message).toContainText('No data');
  // A new listing: its first live bar must appear.
  await page.waitForFunction(() => window.chart.feed.handlers.length);
  await page.evaluate(() => {
    window.chart.feed.emit({ time: Date.UTC(2026, 0, 1), open: 10, high: 12, low: 9, close: 11 });
  });
  await expect(message.locator('> div')).toHaveText('');
  // A live region that appears together with its next text is not announced.
  await expect(message).toBeVisible();
  await expectCandles(page);

  await mount(page, { unknownSymbol: true });
  await expect(message).toContainText('Unknown symbol');
  // Never settles: the chart asks again by itself, and only a press says that it loads.
  await page.evaluate(() => (window.chart.feed.resolveSymbol = () => new Promise(() => {})));
  await retry.click();
  await expect(message).toContainText('Loading');
});

/** A chart whose first request for bars has failed, with the focus on Retry. The next one gets its answer from window.answer(). */
async function onRetry(page: Page): Promise<void> {
  await open(page);
  await page.evaluate(() => {
    const { mount, generateBars } = window.harness;
    window.chart = mount();
    const answer = new Promise<ReturnType<typeof generateBars>>((resolve) => {
      Object.assign(window, { answer: () => resolve(generateBars(120, { step: 86_400_000 })) });
    });
    window.chart.feed.pages = [new Error('No connection'), answer];
  });
  const retry = page.getByRole('button', { name: 'Retry' });
  await expect(retry).toBeVisible();
  await retry.focus();
  // The chart asks again by itself, and the button stays until the answer is there.
  await expect
    .poll(() => page.evaluate(() => window.chart.feed.calls.filter((call) => call === 'bars latest').length))
    .toBe(2);
  await expect(retry).toBeFocused();
}

const answer = (page: Page) => page.evaluate(() => (window as unknown as { answer(): void }).answer());

test('a Retry button that goes without being pressed gives the focus to the chart', async ({ page }) => {
  await onRetry(page);
  await answer(page);
  await expectCandles(page);
  await expect(page.locator('[role=group]')).toBeFocused();

  await onRetry(page);
  await page.evaluate(() => window.chart.chart.update({ symbol: 'MSFT' }));
  await expect(page.locator('[role=group]')).toBeFocused();
});

test('a page that changes the symbol when the chart gets the focus from Retry sees the message of the new one', async ({
  page,
}) => {
  await onRetry(page);
  await page.locator('[role=group]').evaluate((root) => {
    const { feed, chart } = window.chart;
    const change = () => {
      feed.pages = [new Promise(() => {})];
      chart.update({ symbol: 'MSFT' });
    };
    root.addEventListener('focus', change, { once: true });
  });
  await answer(page);
  await expect.poll(() => page.evaluate(() => window.chart.chart.state.symbol)).toBe('MSFT');
  await nextFrame(page);
  await expect(page.locator('[data-part=message] > div')).toHaveText('Loading');
});

for (const [scheme, theme] of [
  ['light', 'dark'],
  ['dark', 'light'],
] as const) {
  test(`forced colors of a ${scheme} system: the outline of a ${theme} chart with the focus can be seen`, async ({
    page,
    browserName,
  }) => {
    test.skip(browserName !== 'chromium', 'Playwright emulates it only there');
    await page.emulateMedia({ forcedColors: 'active', colorScheme: scheme });
    await mount(page, { theme });
    await expect(page.locator('[data-part=legend]')).toContainText('C');
    await page.keyboard.press('Tab');
    await expect(page.locator('[role=group]')).toBeFocused();
    const png = (await page.locator('[role=group]').screenshot()).toString('base64');
    const colors = await page.evaluate(async (png) => {
      const image = Object.assign(new Image(), { src: `data:image/png;base64,${png}` });
      await image.decode();
      const { width, height } = image;
      const context = Object.assign(document.createElement('canvas'), { width, height }).getContext('2d')!;
      context.drawImage(image, 0, 0);
      const at = (inset: number) => {
        const channels = [...context.getImageData(width - inset, height - inset, 1, 1).data].slice(0, 3);
        return `#${channels.map((each) => each.toString(16).padStart(2, '0')).join('')}`;
      };
      return [at(1), at(5)]; // of the outline, and of the corner between the axes
    }, png);
    const { text, background } = await page.evaluate(() => window.chart.chart.state.theme);
    expect(colors).toEqual([text, background]);
  });
}

test('stale mark', async ({ page }) => {
  await mount(page);
  await expectCandles(page);
  const mark = page.getByText('Not live');
  await expect(mark).toHaveCount(0);
  // The base layer has the last-price line, the overlay its tag.
  const layers = ['base', 'overlay'] as const;
  for (const layer of layers) expect(await colored(page, gray, layer)).toBe(0);

  await page.evaluate(() => window.chart.feed.disconnect());
  await expect(mark).toBeVisible();
  await expect(page.getByRole('status')).toHaveText('Not live');
  for (const layer of layers) await expect.poll(() => colored(page, gray, layer)).toBeGreaterThan(30);

  await page.evaluate(() => {
    window.chart.feed.pages.push(window.harness.generateBars(120, { step: 86_400_000 }).slice(-3));
    window.chart.feed.reconnect();
  });
  await expect(mark).toHaveCount(0);
  for (const layer of layers) await expect.poll(() => colored(page, gray, layer)).toBe(0);
});

test('idle page', async ({ page }) => {
  await countFrames(page);
  await mount(page);
  await expectCandles(page);
  const frames = () => page.evaluate(() => (window as unknown as { frameRequests: number }).frameRequests);
  await firstHistory(page);
  const before = await frames();
  await page.waitForTimeout(500);
  expect(await frames()).toBe(before);
});

test('20 charts', async ({ page }) => {
  await open(page);
  await page.evaluate(() => {
    window.charts = Array.from({ length: 20 }, () => window.harness.mount({ width: 200, height: 150 }));
  });
  const drawn = () =>
    page.evaluate(() => window.charts.filter((c) => window.harness.count(c.canvas('base'), '#00ff00') > 0).length);
  await expect.poll(drawn, { timeout: 15_000 }).toBe(20);
});

test('context loss', async ({ page }) => {
  await exposeContext(page);
  await open(page);
  await page.evaluate(() => void (window.charts = [window.harness.mount(), window.harness.mount()]));
  const drawn = () =>
    page.evaluate(() => window.charts.filter((c) => window.harness.count(c.canvas('base'), '#00ff00') > 0).length);
  await expect.poll(drawn, { timeout: 10_000 }).toBe(2);

  await loseContext(page);
  const lost = await page.evaluate(() => {
    // Wipe the pictures, so only a new draw can bring them back.
    for (const chart of window.charts) chart.canvas('base').width++;
    return (window as unknown as { sharedContext: WebGL2RenderingContext }).sharedContext.isContextLost();
  });
  expect(lost).toBe(true);
  expect(await drawn()).toBe(0);
  await restoreContext(page);
  await expect.poll(drawn, { timeout: 10_000 }).toBe(2);
});

test('no WebGL2', async ({ page }) => {
  await page.addInitScript(() => {
    Object.assign(window, { noWebGl: true });
    for (const { prototype } of [HTMLCanvasElement, OffscreenCanvas as unknown as typeof HTMLCanvasElement]) {
      const original = prototype.getContext;
      prototype.getContext = function (this: HTMLCanvasElement, ...args: Parameters<typeof original>) {
        return (window as unknown as { noWebGl: boolean }).noWebGl && args[0] === 'webgl2'
          ? null
          : original.apply(this, args);
      } as typeof original;
    }
  });
  await mount(page);
  await expect(page.locator('[data-part=message]')).toContainText('WebGL2 is not available');
  await expect(page.getByRole('button', { name: 'Retry' })).toBeHidden();
  expect(await page.evaluate(() => [window.chart.errors.map((e) => e.code), window.chart.feed.calls])).toEqual([
    ['webgl-unavailable'],
    [],
  ]);
  const left = await page.evaluate(() => {
    const { chart, box } = window.chart;
    chart.update({ symbol: 'MSFT' });
    chart.destroy();
    chart.destroy();
    return box.childNodes.length;
  });
  expect(left).toBe(0);

  // The failure is not remembered.
  await page.evaluate(() => {
    Object.assign(window, { noWebGl: false });
    window.chart = window.harness.mount();
  });
  await expectCandles(page);
});

test('destroy', async ({ page }) => {
  await countFrames(page);
  await mount(page);
  await expectCandles(page);
  const result = await page.evaluate(async () => {
    const counter = window as unknown as { frameRequests: number };
    const { chart, feed, box } = window.chart;
    chart.destroy();
    const before = counter.frameRequests;
    feed.emit({ time: Date.UTC(2027, 0, 1), open: 1, high: 2, low: 1, close: 2 });
    chart.update({ symbol: 'MSFT' });
    window.chart.setLook({ theme: 'light' });
    await new Promise((resolve) => setTimeout(resolve, 200));
    chart.destroy();
    const framesAfter = counter.frameRequests - before;

    // Also while loading and after a failure.
    const others = [window.harness.mount({ pages: ['pending'] }), window.harness.mount({ unknownSymbol: true })];
    await new Promise((resolve) => setTimeout(resolve, 100));
    for (const other of others) other.chart.destroy();
    return {
      nodes: [box, ...others.map((other) => other.box)].map((element) => element.childNodes.length),
      unsubscribed: feed.calls.includes('unsubscribe'),
      resolved: feed.calls.includes('resolve MSFT'),
      framesAfter,
      aborted: others[0]!.feed.signals.every((signal) => signal.aborted),
    };
  });
  expect(result).toEqual({ nodes: [0, 0, 0], unsubscribed: true, resolved: false, framesAfter: 0, aborted: true });
});

test('strict CSP', async ({ page }) => {
  await page.goto('/test/browser/csp.html');
  await page.waitForFunction(() => document.body.dataset.drawn === 'true');
  expect(await page.evaluate(() => document.body.dataset.violations ?? '')).toBe('');
});
