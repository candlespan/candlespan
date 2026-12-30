// A press on the chart that is for the page. What it says is in test/unit/view/press.test.ts.
import { expect, test, type Page } from '@playwright/test';
import type { AnyModule } from '../../src/module-types.ts';
import type { ChartPress, ViewApi } from '../../src/view.ts';
import { nextFrame } from './chart-setup.ts';
import { at, drag } from './input-setup.ts';
import { errors } from './modules-setup.ts';
import { tap, toucher } from './touch.ts';
import { mountView } from './view-setup.ts';

/** A chart with a line at 100 that can be pressed, and a module that can take the input. */
async function mountPresses(page: Page, chart: { input?: false } = {}) {
  await mountView(page, { chart });
  await page.evaluate(() => {
    const {
      harness,
      chart: { chart },
    } = window;
    const taker = Object.assign(window, { taker: harness.inputTaker() }).taker;
    const own = harness.view({ onPress: (press) => void window.changes.push(press) });
    chart.update({ modules: [own as AnyModule, harness.pickable([{ name: 'line', value: 100 }]), taker] });
    window.view = (chart.modules as unknown as { view: ViewApi }).view;
    window.view.prices.set({ low: 0, high: 200 });
  });
  await nextFrame(page);
}
const presses = (page: Page) => page.evaluate(() => window.changes.splice(0) as ChartPress[]);
const click = async (page: Page, x: number, y: number) => page.mouse.click(...(await at(page, x, y)));

test('a click says the bar and the price, and where to open something', async ({ page }) => {
  await mountPresses(page);
  await click(page, 300, 100);
  const [press, ...more] = await presses(page);
  const [x, y] = await at(page, 300, 100);
  expect(more).toEqual([]);
  expect(press).toMatchObject({ approximate: false, pane: 0, clientX: x, clientY: y, touch: false });
  expect(press!.time).toBe(press!.bar!.time);
  const { height } = (await page.locator('canvas').first().boundingBox())!;
  expect(press!.price).toBeGreaterThan(200 * (1 - 100 / (height - 40)) - 5);
  expect(press!.price).toBe(Math.round(press!.price! * 100) / 100);
});

test('not a drag, a line that can be pressed, a tool, or the axes', async ({ page }) => {
  await mountPresses(page);
  const line = await page.evaluate(() =>
    (
      window.chart.chart as unknown as { picture: { drawn: { frames: { y(value: number): number }[] } } }
    ).picture.drawn.frames[0]!.y(100),
  );
  await drag(page, [300, 100], [360, 100]);
  await click(page, 300, line);
  await click(page, 780, 100);
  await page.evaluate(() => (window as unknown as { taker: { start(): void } }).taker.start());
  await click(page, 320, 100);
  expect(await presses(page)).toEqual([]);
  await page.evaluate(() => (window as unknown as { taker: { end(): void } }).taker.end());
  await click(page, 340, 60);
  expect(await presses(page)).toHaveLength(1);
});

test('a listener that throws is reported, another one counts at once, and `input: false` turns it off', async ({
  page,
}) => {
  await mountPresses(page);
  await page.evaluate(() =>
    window.view.update({
      onPress() {
        throw new Error('Nope');
      },
    }),
  );
  await click(page, 300, 100);
  expect(await errors(page)).toEqual([expect.stringContaining('view: "onPress" threw: Nope')]);
  await page.evaluate(() => window.view.update({ onPress: () => window.changes.push('new') }));
  await click(page, 340, 60);
  await page.evaluate(() => window.chart.chart.update({ input: false }));
  await click(page, 300, 100);
  expect(await presses(page)).toEqual(['new']);
  expect(
    await page.evaluate(() => {
      try {
        window.view.update({ onPress: 1 as never });
        return null;
      } catch (error) {
        return String(error);
      }
    }),
  ).toBe('TypeError: view: "onPress" has to be a function');
});

test.describe('with a finger', () => {
  test.use({ hasTouch: true });
  test('a tap is a press', async ({ page, browserName }) => {
    await mountPresses(page);
    await tap(await toucher(page, browserName), 300, 100);
    expect(await presses(page)).toMatchObject([{ touch: true, pane: 0 }]);
  });
});
