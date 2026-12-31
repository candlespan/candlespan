import { expect, test, type Page } from '@playwright/test';
import { expectCandles, nextFrame, open } from './chart-setup.ts';

/** Where the labels of the price axis begin and end, from the newest frame. */
const labels = (page: Page) =>
  page.evaluate(() => {
    const { texts } = window as unknown as { texts: { text: string; start: number; end: number }[] };
    const prices = texts.filter(({ text }) => /^1,234,\d+\.\d\d$/.test(text));
    return {
      count: prices.length,
      start: Math.min(...prices.map(({ start }) => start)),
      end: Math.max(...prices.map(({ end }) => end)),
    };
  });

for (const way of ['loaded by the page', 'loaded before it is added'] as const) {
  test(`a font that arrives after the first frame, ${way}: no price loses a digit`, async ({ page }) => {
    await page.addInitScript(() => {
      const texts: { text: string; start: number; end: number }[] = [];
      Object.assign(window, { texts });
      const { fillText, clearRect } = CanvasRenderingContext2D.prototype;
      CanvasRenderingContext2D.prototype.fillText = function (text, x, y) {
        texts.push({ text, start: x, end: x + this.measureText(text).width });
        fillText.call(this, text, x, y);
      };
      CanvasRenderingContext2D.prototype.clearRect = function (...area) {
        if (this.canvas.dataset.layer === 'overlay') {
          texts.length = 0;
        }
        clearRect.apply(this, area);
      };
    });
    await open(page);
    await page.evaluate(() => {
      const { mount, colors } = window.harness;
      window.chart = mount({ theme: { ...colors, fontFamily: 'Broker, sans-serif' }, priceOffset: 1_234_500 });
    });
    await expectCandles(page);
    const before = await labels(page);
    expect(before.count).toBeGreaterThan(3);
    expect(before.end).toBeLessThanOrEqual(800);
    // A wide font without a file: a common one, and larger where a browser can do that.
    await page.evaluate(async (way) => {
      const source = 'local("Verdana Bold"), local("Verdana-Bold"), local("Arial"), local("Liberation Sans")';
      const face = new FontFace('Broker', source, { sizeAdjust: '150%' } as FontFaceDescriptors);
      if (way === 'loaded by the page') {
        document.fonts.add(face);
      }
      await face.load();
      document.fonts.add(face);
    }, way);
    // Only the labels are drawn again for this.
    await page.mouse.move(300, 200);
    await nextFrame(page);
    const after = await labels(page);
    expect(after.count).toBeGreaterThan(3);
    expect(after.end).toBeLessThanOrEqual(800);
    // The font is there, and the axis has made room for it.
    expect(after.end - after.start).toBeGreaterThan(1.2 * (before.end - before.start));
  });
}
