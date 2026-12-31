// What the panes show while bars are replaced, and after a layer has failed.
import { expect, test, type Page } from '@playwright/test';
import { nextFrame } from './chart-setup.ts';
import { layout, move, ready } from './input-setup.ts';

type Recorded = { pictures: number[][] };

/** Keeps the numbers of every picture of the overlay in window.pictures. */
const recordPictures = (page: Page) =>
  page.addInitScript(() => {
    const pictures: number[][] = [];
    Object.assign(window, { pictures });
    const { clearRect, fillText } = CanvasRenderingContext2D.prototype;
    // Every picture starts with an empty canvas.
    CanvasRenderingContext2D.prototype.clearRect = function (...args) {
      if (this.canvas.dataset.layer === 'overlay') {
        pictures.push([]);
      }
      clearRect.apply(this, args);
    };
    CanvasRenderingContext2D.prototype.fillText = function (text, ...args) {
      if (/^-?[\d,]+\.\d+$/.test(text)) {
        pictures.at(-1)?.push(Number(text.replaceAll(',', '')));
      }
      fillText.call(this, text, ...args);
    };
  });

for (const name of ['reload()', 'a new datafeed']) {
  test(`${name}: no picture has values of both the old and the new bars`, async ({ page }) => {
    await recordPictures(page);
    await ready(page, { extraPanes: 2 });
    await move(page, 300, (await layout(page)).panes[1]!.top + 30);
    await nextFrame(page);
    await page.evaluate((name) => {
      const { chart, harness } = window;
      const pages = [
        harness.generateBars(120, { step: 86_400_000 }).map(({ time, open, high, low, close }) => ({
          time,
          open: open + 1000,
          high: high + 1000,
          low: low + 1000,
          close: close + 1000,
        })),
      ];
      if (name === 'reload()') {
        chart.feed.pages = pages;
        chart.chart.reload();
      } else {
        chart.chart.update({ datafeed: Object.assign(new harness.FakeDatafeed(), { pages }) });
      }
    }, name);
    await expect(page.locator('[data-part=legend]')).toContainText('Close\u00a01');
    await nextFrame(page);
    const pictures = await page.evaluate(() =>
      (window as unknown as Recorded).pictures.filter((numbers) => numbers.length),
    );
    const isNew = pictures.map((numbers) => numbers.map((value) => value > 1000));
    for (const flags of isNew) {
      expect(new Set(flags).size).toBe(1);
    }
    expect([isNew[0]![0], isNew.at(-1)![0]]).toEqual([false, true]);
    // The labels of three axes, the last price and the crosshair.
    expect(pictures.at(-1)!.length).toBeGreaterThan(8);
  });
}

test('without bars nothing of a pane stays', async ({ page }) => {
  await ready(page, { extraPanes: 2 });
  await move(page, 300, 300);
  await page.evaluate(() => {
    window.chart.feed.pages = [[]];
    window.chart.chart.update({ symbol: 'MSFT' });
  });
  await expect(page.getByText('No data')).toBeVisible();
  await nextFrame(page);
  expect(await page.evaluate(() => window.harness.painted(window.chart.canvas('overlay')))).toBe(0);
});

test('a layer that throws while the chart is resized: the first paint has the new size and only the candles', async ({
  page,
}) => {
  await ready(page);
  const { same, left } = await page.evaluate(async () => {
    const { harness, chart } = window;
    const frames = async () => {
      for (let i = 0; i < 3; i++) {
        await new Promise(requestAnimationFrame);
      }
    };
    const picture = ({ canvas } = chart) => canvas('base').toDataURL() + canvas('overlay').toDataURL();
    let broken = false;
    const layer = {
      draw(painter: { rect(...args: unknown[]): void }) {
        painter.rect(0, 0, 50, 50, '#ff00ff');
        if (broken) {
          throw new Error('broken');
        }
      },
    };
    harness.setPanes(chart.chart, [{ layers: [layer] }, { layers: [layer] }]);
    await frames();
    const other = harness.mount({ width: 400 });
    while (!other.box.textContent!.includes('Close\u00a0')) {
      await frames();
    }
    broken = true;
    // Created after the observer of the chart, so it runs after it, and still before the paint.
    const painted = new Promise<string>((resolve) => {
      new ResizeObserver(([entry]) => entry!.contentRect.width === 400 && resolve(picture())).observe(chart.box);
    });
    chart.box.style.width = '400px';
    return { same: (await painted) === picture(other), left: chart.errors.map(String) };
  });
  expect({ same, left }).toEqual({ same: true, left: ['ChartError: Module "panes" failed: broken'] });
});

test('a layer that changes the chart while it is drawn gets a frame for that change', async ({ page }) => {
  await ready(page, { step: 3_600_000, chart: { interval: '1h', grid: { vertical: true } } });
  const pictures = await page.evaluate(async () => {
    const { harness, chart } = window;
    const picture = async (mounted = chart) => {
      await new Promise(requestAnimationFrame);
      await new Promise(requestAnimationFrame);
      await new Promise(requestAnimationFrame);
      return mounted.canvas('base').toDataURL();
    };
    const before = await picture();
    // The time grid of half an hour's difference lies elsewhere.
    const timezone = 'Asia/Kolkata';
    harness.setPanes(chart.chart, [{ layers: [{ draw: () => chart.chart.update({ timezone }) }] }]);
    const changed = await picture();
    const other = harness.mount({ step: 3_600_000, chart: { interval: '1h', timezone, grid: { vertical: true } } });
    while (!other.box.textContent!.includes('Close\u00a0')) {
      await new Promise(requestAnimationFrame);
    }
    return { old: changed === before, right: changed === (await picture(other)) };
  });
  expect(pictures).toEqual({ old: false, right: true });
});
