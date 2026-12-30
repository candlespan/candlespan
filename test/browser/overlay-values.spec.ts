// The numbers on the price axis: the price tag and the tags of the crosshair.
import { expect, test, type Page } from '@playwright/test';
import { control, expectCandles, nextFrame, open, recordTexts } from './chart-setup.ts';
import { layout, move, ready, shown } from './input-setup.ts';

type Texts = { texts: { text: string; x: number }[] };

/** What is written right of the plot after this change. The tags come last. */
async function axisAfter(page: Page, change: () => Promise<void>): Promise<string[]> {
  await nextFrame(page);
  await page.evaluate(() => void ((window as unknown as Texts).texts.length = 0));
  await change();
  await nextFrame(page);
  const { width } = await layout(page);
  return page.evaluate(
    (width) => (window as unknown as Texts).texts.filter(({ x }) => x > width).map(({ text }) => text),
    width,
  );
}

test('scrolled back until the last bar is out of view, the tag still has the last price, also after a tick', async ({
  page,
}) => {
  await recordTexts(page);
  await ready(page, { bars: 300 });
  const last = await page.evaluate(() => window.harness.generateBars(300, { step: 86_400_000 }).at(-1)!);
  await page.evaluate((last) => window.chart.feed.emit(last), last);
  const scrolled = await axisAfter(page, () => control(page, 'panBy', 900, 0));
  expect((await shown(page)).rightOffset).toBeLessThan(-50);
  expect(scrolled.at(-1)).toBe(last.close.toFixed(2));
  const close = last.close + 0.37;
  const tick = { ...last, close, high: Math.max(last.high, close) };
  const ticked = await axisAfter(page, () => page.evaluate((tick) => window.chart.feed.emit(tick), tick));
  expect(ticked.at(-1)).toBe(close.toFixed(2));
});

test('the tag of the crosshair in the pane of an indicator is not rounded to the tick of the price', async ({
  page,
}) => {
  await recordTexts(page);
  await ready(page, { bars: 300, info: { tickSize: 1 } });
  await page.evaluate(() => {
    const { indicators, rsi, macd } = window.harness;
    const module = indicators({ available: [rsi, macd], initial: [{ id: 'rsi' }, { id: 'macd' }], controls: false });
    window.chart.chart.update({ modules: [module] });
  });
  await nextFrame(page);
  const { panes } = await layout(page);
  for (const [pane, decimals] of [
    [panes[1]!, 1],
    [panes[2]!, 2],
  ] as const) {
    for (const y of [23, 37, 51]) {
      const { min, max } = pane.range!;
      const value = max - (y / pane.height) * (max - min);
      const written = await axisAfter(page, () => move(page, 300, pane.top + y));
      expect(written.at(-1)).toBe(value.toFixed(decimals));
    }
  }
});

for (const crosshair of ['rgba(160, 170, 190, 0.4)', 'rgba(0, 0, 0, 0.3)']) {
  test(`with a crosshair in ${crosshair} no label of an axis shines through its tags`, async ({ page }) => {
    await open(page);
    await page.evaluate((crosshair) => {
      const { mount, colors } = window.harness;
      window.chart = mount({ theme: { ...colors, crosshair } });
    }, crosshair);
    await expectCandles(page);
    const { width, height } = await layout(page);
    const dpr = await page.evaluate(() => devicePixelRatio);
    /** The least alpha in a part of the overlay. */
    const alpha = (left: number, top: number, right: number, bottom: number) =>
      page.evaluate(
        ([left, top, right, bottom]) => {
          const context = window.chart.canvas('overlay').getContext('2d')!;
          const { data } = context.getImageData(left!, top!, right! - left!, bottom! - top!);
          return Math.min(...data.filter((_, i) => i % 4 === 3));
        },
        [left, top, right, bottom].map((length) => length * dpr),
      );
    for (const y of [103, 207, 311]) {
      await move(page, 400, y);
      await nextFrame(page);
      expect(await alpha(width + 2, y - 7, 795, y + 7)).toBe(255);
      expect(await alpha(398, height + 7, 402, height + 21)).toBe(255);
    }
  });
}
