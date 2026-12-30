import { expect, test, type Page } from '@playwright/test';
import { expectCandles, mount, open } from './chart-setup.ts';

const buffers = (page: Page) =>
  page.evaluate(() =>
    (['base', 'overlay'] as const).map((layer) => {
      const { width, height } = window.chart.canvas(layer);
      return [width, height];
    }),
  );

/** Replaces matchMedia, so that changeDensity decides when the density changes. */
const fakeDensity = (page: Page) =>
  page.addInitScript(() => {
    const listeners = new Set<EventListener>();
    Object.assign(window, { listeners });
    window.matchMedia = () =>
      ({
        addEventListener: (_type: string, listener: EventListener) => void listeners.add(listener),
        removeEventListener: (_type: string, listener: EventListener) => void listeners.delete(listener),
      }) as unknown as MediaQueryList;
  });

const changeDensity = (page: Page, ratio: number) =>
  page.evaluate((ratio) => {
    Object.defineProperty(window, 'devicePixelRatio', { value: ratio, configurable: true });
    const { listeners } = window as unknown as { listeners: Set<EventListener> };
    for (const listener of [...listeners]) listener(new Event('change'));
  }, ratio);

// Device emulation changes devicePixelRatio, but Chromium and Firefox keep reporting the device-pixel box at the
// host's density. A buffer of that size holds only the top left of what is drawn.
for (const ratio of [1.25, 1.5, 2]) {
  test.describe(`emulated density ${ratio}`, () => {
    test.use({ deviceScaleFactor: ratio });

    test('the canvas holds the whole chart', async ({ page }) => {
      await mount(page);
      await expectCandles(page);
      await expect.poll(() => buffers(page)).toEqual(Array(2).fill([800 * ratio, 500 * ratio]));
    });
  });
}

// A box that stays at the host's density does not change with the ratio, so the observer alone would not notice.
test.describe('at density 2', () => {
  test.use({ deviceScaleFactor: 2 });

  test('follows a ratio change while the device-pixel box is of no use', async ({ page }) => {
    await page.addInitScript(() => {
      Object.defineProperty(ResizeObserverEntry.prototype, 'devicePixelContentBoxSize', {
        get(this: ResizeObserverEntry) {
          return [{ inlineSize: this.contentRect.width, blockSize: this.contentRect.height }];
        },
      });
    });
    await fakeDensity(page);
    await mount(page);
    await expectCandles(page);
    await changeDensity(page, 3);
    await expect.poll(() => buffers(page)).toEqual(Array(2).fill([2400, 1500]));
  });
});

// Snapping to the pixel grid makes the real box differ from width * devicePixelRatio by up to a pixel.
test('a device-pixel box one pixel off is taken as it is', async ({ page }) => {
  await page.addInitScript(() => {
    Object.defineProperty(ResizeObserverEntry.prototype, 'devicePixelContentBoxSize', {
      get(this: ResizeObserverEntry) {
        const { width, height } = this.contentRect;
        return [{ inlineSize: width * devicePixelRatio + 1, blockSize: height * devicePixelRatio - 1 }];
      },
    });
  });
  await mount(page);
  await expectCandles(page);
  const dpr = await page.evaluate(() => devicePixelRatio);
  await expect.poll(() => buffers(page)).toEqual(Array(2).fill([800 * dpr + 1, 500 * dpr - 1]));
});

// Browser zoom changes the CSS size of a chart that fills the window and the ratio, but not the device-pixel box, so
// the observer says nothing. No browser zooms from a test, so here the observer reports only what observe() asks for.
test('reads the size again when the density changes', async ({ page }) => {
  await fakeDensity(page);
  await page.addInitScript(() => {
    const Real = ResizeObserver;
    window.ResizeObserver = function (callback: ResizeObserverCallback) {
      let asked = false;
      const real = new Real((entries, self) => {
        if (asked) callback(entries, self);
        asked = false;
      });
      return {
        observe: (...args: Parameters<ResizeObserver['observe']>) => {
          asked = true;
          real.observe(...args);
        },
        unobserve: (target: Element) => real.unobserve(target),
        disconnect: () => real.disconnect(),
      };
    } as unknown as typeof ResizeObserver;
  });
  await mount(page);
  await expectCandles(page);
  await page.evaluate(() => Object.assign(window.chart.box.style, { width: '400px', height: '250px' }));
  await changeDensity(page, 3);
  await expect.poll(() => buffers(page)).toEqual(Array(2).fill([1200, 750]));
});

test('a chart destroyed by onError during its first draw leaves no density watch', async ({ page }) => {
  await fakeDensity(page);
  await open(page);
  const left = await page.evaluate(async () => {
    CanvasRenderingContext2D.prototype.drawImage = () => {
      throw new Error('boom');
    };
    const failed = new Promise<void>((resolve) => {
      window.chart = window.harness.mount({
        chart: {
          onError: () => {
            window.chart.chart.destroy();
            resolve();
          },
        },
      });
    });
    await failed;
    await new Promise(requestAnimationFrame);
    return (window as unknown as { listeners: Set<EventListener> }).listeners.size;
  });
  expect(left).toBe(0);
});
