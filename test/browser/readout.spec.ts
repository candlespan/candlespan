// What the chart tells a strip of the page: always the same bar as the legend, and never one of the symbol before.
import { expect, test, type Page } from '@playwright/test';
import type { Readout } from '../../src/types.ts';
import { control, expectCandles, mount, nextFrame } from './chart-setup.ts';
import { mountIndicators } from './indicators-setup.ts';
import { errors } from './modules-setup.ts';

declare global {
  interface Window {
    readouts: (Readout | null)[];
  }
}

const listen = async (page: Page) => {
  await page.evaluate(() => {
    window.readouts = [];
    window.chart.chart.update({ onReadout: (readout) => void window.readouts.push(readout) });
  });
  await nextFrame(page);
};

const last = (page: Page) => page.evaluate(() => window.readouts.at(-1));
const count = (page: Page) => page.evaluate(() => window.readouts.length);
const legend = (page: Page) =>
  page.evaluate(() => window.chart.box.querySelector('[data-part=legend]')!.textContent!.replaceAll('\u00a0', ' '));

test('the last bar, the one under the crosshair, and the rows at that bar, also without a legend', async ({ page }) => {
  await mountIndicators(page, [{ id: 'sma' }, { id: 'sma' }, { id: 'rsi' }]);
  await listen(page);
  const latest = (await last(page))!;
  expect(latest).toMatchObject({ symbol: 'AAPL', interval: '1D', selected: false, live: true, notices: [] });
  expect(latest.rows.map(({ label, pane }) => [label, pane])).toEqual([
    ['SMA 20', 0],
    ['SMA 20', 0],
    ['RSI 14', 1],
  ]);
  expect(new Set(latest.rows.map(({ key }) => key)).size).toBe(3);
  const { prices } = latest;
  expect(await legend(page)).toContain(`Latest · ${latest.time}`);
  expect(await legend(page)).toContain(
    `Open ${prices.open}  High ${prices.high}  Low ${prices.low}  Close ${prices.close}`,
  );
  expect(latest.last).toEqual({ price: latest.bar.close, text: prices.close, time: latest.bar.time });

  await control(page, 'setCrosshair', { x: 200, y: 150 });
  const picked = (await last(page))!;
  expect(picked).toMatchObject({ selected: true, last: latest.last });
  expect(picked.bar.time).toBeLessThan(latest.bar.time);
  expect(await legend(page)).toContain(`Selected · ${picked.time}`);
  expect(picked.rows.map(({ key }) => key)).toEqual(latest.rows.map(({ key }) => key));
  expect(picked.rows[0]!.values).not.toEqual(latest.rows[0]!.values);

  const before = await count(page);
  await page.evaluate(() => window.chart.chart.update({ legend: false }));
  await nextFrame(page);
  expect(await count(page)).toBe(before); // nothing is new
  await page.evaluate(() => window.chart.chart.update({ onReadout: undefined }));
  await control(page, 'setCrosshair', null);
  expect(await count(page)).toBe(before);
  expect(await errors(page)).toEqual([]);
});

test('another symbol: null before update returns, also in a chart that is hidden', async ({ page }) => {
  await mount(page);
  await expectCandles(page);
  await listen(page);
  const symbols = () => page.evaluate(() => window.readouts.map((readout) => readout && readout.symbol));
  const seen = await page.evaluate(async () => {
    const { chart, box, feed } = window.chart;
    const symbols = () => window.readouts.map((readout) => readout && readout.symbol);
    feed.pages = [new Promise(() => {})];
    chart.update({ symbol: 'MSFT' });
    const shown = symbols();
    // Hidden, and shown again with its bars.
    box.style.display = 'none';
    // The chart hears of its size at the end of a frame.
    for (let i = 0; i < 2; i++) {
      await new Promise(requestAnimationFrame);
    }
    feed.pages = [window.harness.generateBars(120, { step: 86_400_000 })];
    chart.update({ symbol: 'NEXT' });
    await new Promise((resolve) => setTimeout(resolve, 100));
    const hidden = symbols();
    box.style.display = '';
    return { shown, hidden };
  });
  expect(seen).toEqual({ shown: ['AAPL', null], hidden: ['AAPL', null] });
  await expect.poll(symbols).toEqual(['AAPL', null, 'NEXT']);
});

test('a new chart says that there is nothing yet, so a strip loses the price of the chart before it', async ({
  page,
}) => {
  await mount(page);
  const inside = await page.evaluate(() => {
    window.readouts = [];
    let isMade = false;
    const inside: unknown[] = [];
    const onReadout = (readout: Readout | null) => {
      window.readouts.push(readout);
      if (!isMade) {
        inside.push(readout);
      }
    };
    window.chart = window.harness.mount({ chart: { symbol: 'MSFT', onReadout } });
    isMade = true;
    return inside;
  });
  expect(inside).toEqual([]); // the page does not have the chart yet
  await expect
    .poll(() => page.evaluate(() => window.readouts.map((readout) => readout && readout.symbol)))
    .toEqual([null, 'MSFT']);
});

test('the feed stops: not live, and an error of the page takes everything away', async ({ page }) => {
  await mount(page);
  await expectCandles(page);
  await listen(page);
  await page.evaluate(() => window.chart.feed.reconnect());
  await expect.poll(async () => (await last(page))?.live).toBe(true);
  const live = await page.evaluate(() => {
    window.chart.feed.disconnect();
    return window.readouts.at(-1)!.live;
  });
  expect(live).toBe(false);
  await page.evaluate(() =>
    window.chart.chart.update({
      priceAxis: {
        format() {
          throw new Error('no format');
        },
      },
    }),
  );
  await nextFrame(page);
  expect(await last(page)).toBeNull();
});

test('a listener that destroys the chart, at once or when another symbol comes', async ({ page }) => {
  for (const wanted of ['value', 'null'] as const) {
    await mount(page);
    await expectCandles(page);
    const calls = await page.evaluate(async (wanted) => {
      const { chart } = window.chart;
      let calls = 0;
      chart.update({
        onReadout(readout) {
          calls++;
          if (wanted === 'value' || !readout) {
            chart.destroy();
          }
        },
      });
      // Frames and not a time: a busy browser may paint none for longer.
      const frames = async () => {
        for (let i = 0; i < 3; i++) {
          await new Promise(requestAnimationFrame);
        }
      };
      await frames();
      chart.update({ symbol: 'MSFT' });
      await frames();
      return calls;
    }, wanted);
    expect(calls).toBe(wanted === 'value' ? 1 : 2);
    expect(await errors(page)).toEqual([]);
  }
});

test('a bar that is picked with the keyboard is spoken, and its price that ticks is not', async ({ page }) => {
  await mount(page);
  await expectCandles(page);
  const spoken = page.locator('[data-part=spoken-bar]');
  await control(page, 'setCrosshair', { x: 200, y: 150 });
  await expect(spoken).toHaveText('');
  await control(page, 'setCrosshair', null);
  await control(page, 'moveCrosshair', -1);
  const text = await spoken.textContent();
  expect(text).toMatch(/^[A-Z][a-z]{2} \d+, Open\s\d+\.\d\d\s+High\s\d+\.\d\d\s+Low\s\d+\.\d\d\s+Close\s\d+\.\d\d$/);
  await page.evaluate(() => {
    const last = window.harness.generateBars(120, { step: 86_400_000 }).at(-1)!;
    window.chart.feed.emit({ ...last, close: last.low });
  });
  await nextFrame(page);
  await expect(spoken).toHaveText(text!);
  await control(page, 'moveCrosshair', -1);
  await expect(spoken).not.toHaveText(text!);
  await control(page, 'setCrosshair', null);
  await expect(spoken).toHaveText('');
});
