// A line is dragged on an axis in percent: the close from which it counts stands still too, whatever arrives.
import { expect, test, type Page } from '@playwright/test';
import type { Drawn } from '../../src/chart/pane-frame.ts';
import { confirmLive, nextFrame, recordTexts } from './chart-setup.ts';
import { heard, mountLine, valueAt } from './hits-setup.ts';
import { readFrame } from './percent-setup.ts';
import { emit, grab, still } from './scale-setup.ts';

const SINCE = /^(Log · )?% since the close of /;

async function mountDrag(page: Page, log = false): Promise<void> {
  await recordTexts(page);
  await mountLine(page, 105);
  await page.evaluate((log) => {
    window.scales = window.harness.percentScale(log);
    window.chart.chart.update({ modules: [window.scales, window.line] });
  }, log);
  await confirmLive(page);
  await nextFrame(page);
}

/** What must not move while the button is down. */
const held = async (page: Page) => ({ ...(await still(page)), state: (await readFrame(page)).state });

for (const log of [false, true]) {
  test.describe(log ? 'on a logarithm' : 'on a linear axis', () => {
    test('a new bar and a new high arrive during a drag', async ({ page }) => {
      await mountDrag(page, log);
      const y = await grab(page);
      const before = await held(page);
      expect(before).toMatchObject({ rows: [expect.stringMatching(SINCE)], state: 'percent' });
      await emit(page, { high: 200 }, 1);
      expect(await held(page)).toEqual(before);
      // The line is where the pointer is, up to the pixel that the press was away from it.
      expect(Math.abs(before.value - (await valueAt(page, y)))).toBeLessThan(0.05);
      await page.mouse.up();
      const after = await held(page);
      expect(after.value).toBe(before.value);
      expect(after.rows).toEqual([expect.stringMatching(SINCE)]);
      // The first visible bar is the next one by now.
      expect(after.rows).not.toEqual(before.rows);
      expect(after.range.max).toBeGreaterThan(200);
      expect((await heard(page)).at(-1)).toBe('release');
    });
  });
}

test('a close of -5 becomes the first visible one during a drag: percent until the release', async ({ page }) => {
  await mountDrag(page);
  // Its label makes the axis wider, which takes one bar away.
  await page.evaluate(async () => {
    const { chart, feed } = window.chart;
    const { from } = (chart as unknown as { picture: { drawn: Drawn } }).picture.drawn.layout.visible!;
    feed.pages = [
      window.harness
        .generateBars(120, { step: 86_400_000 })
        .map((bar, i) => (i === from + 2 ? { ...bar, low: -5, close: -5 } : bar)),
    ];
    chart.reload();
    while (!chart.state.live) {
      await new Promise(requestAnimationFrame);
    }
  });
  await confirmLive(page);
  await nextFrame(page);
  await grab(page);
  const before = await held(page);
  expect(before).toMatchObject({ rows: [expect.stringMatching(SINCE)], state: 'percent' });
  await emit(page, {}, 1);
  expect(await held(page)).toEqual(before);
  await page.mouse.up();
  expect(await held(page)).toMatchObject({
    value: before.value,
    state: 'price',
    rows: [expect.stringMatching(/^No percentage: at or below 0 at the close of /)],
  });
});

test('prices that are chosen during a drag count after the release', async ({ page }) => {
  await mountDrag(page);
  await grab(page);
  const before = await held(page);
  await page.evaluate(() => window.scales.set({ labels: 'price' }));
  expect(await held(page)).toEqual(before);
  await page.mouse.up();
  expect(await held(page)).toMatchObject({ value: before.value, rows: [], state: 'price' });
});

test('the tag of the last price says the real one, also far below the held axis', async ({ page }) => {
  await mountDrag(page);
  await grab(page);
  // The tag is wider then, and with a narrower plot another bar is the first one.
  const { first } = await readFrame(page);
  await emit(page, { low: -5, close: -5 });
  const { axis } = await readFrame(page);
  expect(axis.slice(-2)).toEqual([`${((-5 / first.close - 1) * 100).toFixed(2)}%`, '-5.00']);
  await page.mouse.up();
});
