import { expect, test, type Page } from '@playwright/test';
import { expectCandles, mount, nextFrame, open } from './chart-setup.ts';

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
    for (const listener of [...listeners]) {
      listener(new Event('change'));
    }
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

// `zoom` of the page's CSS is not in devicePixelRatio, and only a part of the pixels would be drawn.
for (const ratio of [1, 2]) {
  test.describe(`in a page with zoom at density ${ratio}`, () => {
    test.use({ deviceScaleFactor: ratio });

    for (const zoom of [0.5, 1.5]) {
      test(`the canvas has the pixels of the screen at zoom ${zoom}`, async ({ page }) => {
        await open(page);
        await page.evaluate((zoom) => {
          document.body.style.zoom = String(zoom);
          window.chart = window.harness.mount();
        }, zoom);
        await expectCandles(page);
        const scale = ratio * zoom;
        await expect.poll(() => buffers(page)).toEqual(Array(2).fill([800 * scale, 500 * scale]));
      });
    }

    test('a browser that does not tell the zoom: that of a shadow tree around a slot counts too', async ({ page }) => {
      await open(page);
      await page.evaluate(() => {
        delete (Element.prototype as { currentCSSZoom?: number }).currentCSSZoom;
        document.body.style.zoom = '2';
        const host = document.body.appendChild(document.createElement('div'));
        const root = host.attachShadow({ mode: 'open' });
        root.append(document.createElement('div'));
        root.querySelector('div')!.style.zoom = '1.5';
        root.querySelector('div')!.append(document.createElement('slot'));
        window.chart = window.harness.mount();
        host.append(window.chart.box);
        window.chart.box.style.width = '600px';
      });
      await expect.poll(() => buffers(page)).toEqual(Array(2).fill([600 * ratio * 3, 500 * ratio * 3]));
    });
  });
}

test('the pointer hits the same bar and price, and drags as far, in a page with zoom', async ({ page }) => {
  const seen = async (zoom: number) => {
    await open(page);
    await page.evaluate((zoom) => {
      document.body.style.zoom = String(zoom);
      window.chart = window.harness.mount();
    }, zoom);
    await expectCandles(page);
    const { x, y } = (await page.locator('canvas[data-layer=base]').boundingBox())!;
    const at = (left: number, top: number) => [x + left * zoom, y + top * zoom] as const;
    const legend = async () => {
      await nextFrame(page);
      return page.locator('[data-part=legend]').textContent();
    };
    const last = await legend();
    await page.mouse.move(...at(300, 200));
    const hovered = await legend();
    await page.mouse.down();
    await page.mouse.move(...at(350, 200), { steps: 5 });
    await page.mouse.move(...at(420, 200), { steps: 5 });
    await page.mouse.up();
    await page.mouse.move(...at(300, 200));
    return [last, hovered, await legend()];
  };
  const plain = await seen(1);
  expect(new Set(plain).size).toBe(3);
  expect(await seen(1.5)).toEqual(plain);
});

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
        if (asked) {
          callback(entries, self);
        }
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
