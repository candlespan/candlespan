import { expect, test } from '@playwright/test';
import { colored, confirmLive, expectCandles, exposeContext, mount } from './chart-setup.ts';

// WEBGL_lose_context, which the other tests use, takes only the WebGL context away. When the graphics process itself
// ends, as after a reset of the driver, Chromium copies nothing any more from the canvas that the context belongs to.
// And if that happens twice in a short time, it blocks WebGL for the page on canvas elements, but not on an OffscreenCanvas.
test('all charts come back after the browser has lost its graphics process, also a second time', async ({
  playwright,
  browserName,
  channel,
  baseURL,
}) => {
  test.skip(browserName !== 'chromium', 'only Chromium can end it on request');
  // A browser of its own, because this hits all its pages.
  const browser = await playwright.chromium.launch({ channel });
  try {
    const page = await browser.newPage({ baseURL });
    await exposeContext(page);
    await mount(page);
    await expectCandles(page);
    await confirmLive(page);
    const candles = await colored(page, '#00ff00');
    const devtools = await browser.newBrowserCDPSession();
    for (let i = 0; i < 2; i++) {
      await page.evaluate(() => {
        const { canvas } = (window as unknown as { sharedContext: WebGL2RenderingContext }).sharedContext;
        Object.assign(window, { restored: false });
        canvas.addEventListener('webglcontextrestored', () => Object.assign(window, { restored: true }));
        // One that stands still, next to the one that gets a price.
        window.charts = [window.harness.mount()];
      });
      await expect.poll(() => page.evaluate(() => window.charts[0]!.chart.state.status)).toBe('ready');
      await devtools.send('Browser.crashGpuProcess');
      await page.waitForFunction(() => (window as unknown as { restored: boolean }).restored);
      await confirmLive(page);
      await page.evaluate(() => void window.charts.push(window.harness.mount()));
      const seen = () =>
        page.evaluate(() =>
          [window.chart, ...window.charts].map(({ chart, canvas, box }) => ({
            status: chart.state.status,
            message: box.querySelector('[data-part=message] div')!.textContent,
            candles: window.harness.count(canvas('base'), '#00ff00'),
            hasLabels: window.harness.painted(canvas('overlay')) > 0,
          })),
        );
      await expect.poll(seen).toEqual(Array(3).fill({ status: 'ready', message: '', candles, hasLabels: true }));
    }
  } finally {
    await browser.close();
  }
});
