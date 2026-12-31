import { expect, test } from '@playwright/test';
import { open } from './chart-setup.ts';

test('Firefox that gives noise for the pixels of a canvas still shows the colors of the theme', async ({
  playwright,
  browserName,
  baseURL,
  page,
}) => {
  test.skip(browserName !== 'firefox', 'a setting of Firefox');
  const browser = await playwright.firefox.launch({
    firefoxUserPrefs: { 'privacy.resistFingerprinting': true, 'webgl.force-enabled': true },
  });
  try {
    const guarded = await browser.newPage({ baseURL });
    await open(guarded);
    const read = await guarded.evaluate(async () => {
      const { mount, volume, cssColors } = window.harness;
      const { chart, box, errors } = mount({
        width: 600,
        height: 300,
        chart: { modules: [volume({ pane: 'main', color: 'direction' })], candles: { hollow: false } },
      });
      while (chart.state.status !== 'ready' || !box.querySelector('[data-part=legend-row]')) {
        await new Promise(requestAnimationFrame);
      }
      const colors = ['#ff0000', 'hsl(120 100% 50% / 0.5)', 'rebeccapurple', 'transparent'].map(cssColors());
      return { errors: errors.map(String), colors };
    });
    expect(read).toEqual({ errors: [], colors: [0xff0000ff, 0x8000ff00, 0xff993366, 0] });
    const picture = (await guarded.screenshot()).toString('base64');
    // Read in the usual browser of the test, because the guarded one would give noise for this too.
    const found = await page.evaluate(async (picture) => {
      const image = new Image();
      image.src = `data:image/png;base64,${picture}`;
      await image.decode();
      const context = document.createElement('canvas').getContext('2d')!;
      Object.assign(context.canvas, { width: image.width, height: image.height });
      context.drawImage(image, 0, 0);
      // Without the axis: the tag of the last price has the right color in any case.
      const { data } = context.getImageData(0, 0, 500, 270);
      const found = { up: 0, down: 0 };
      for (let i = 0; i < data.length; i += 4) {
        const color = data.subarray(i, i + 3).join();
        if (color === '0,255,0') {
          found.up++;
        }
        if (color === '255,0,0') {
          found.down++;
        }
      }
      return found;
    }, picture);
    expect(found.up).toBeGreaterThan(500);
    expect(found.down).toBeGreaterThan(500);
  } finally {
    await browser.close();
  }
});
