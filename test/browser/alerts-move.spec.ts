import { expect, test, type Page } from '@playwright/test';
import type { Frame, ModuleChart } from '../../src/module-types.ts';
import { alertAt } from '../helpers/some-alerts.ts';
import { api, heightOf, lineAt, mountAlerts, priceAt, serve } from './alerts-setup.ts';
import { nextFrame } from './chart-setup.ts';
import { giveFinger } from './finger-setup.ts';
import { list } from './hit-list-setup.ts';
import { at, drag, move, PLOT, shown } from './input-setup.ts';

/** Where the bell stands. */
const middle = () => PLOT.width / 2;
const prices = (page: Page) => page.evaluate(() => window.server.alerts.map(({ rule }) => rule.price));

async function mountOne(page: Page, y = 200): Promise<number> {
  await mountAlerts(page, []);
  const price = await priceAt(page, y);
  await serve(page, [alertAt(price)]);
  await expect.poll(() => lineAt(page, price)).toBeGreaterThan(20);
  return price;
}

test('the bell is dragged to another price, which is written once', async ({ page }) => {
  const price = await mountOne(page);
  await page.evaluate(() => {
    const { save } = window.server;
    Object.assign(window, { saves: 0 });
    window.server.save = (change) => ((window as unknown as { saves: number }).saves++, save(change));
  });
  await move(page, middle(), 200);
  await page.mouse.down();
  await move(page, middle(), 280, 5);
  // What is written is the price of the last picture.
  await nextFrame(page);
  await page.mouse.up();
  const next = await priceAt(page, 280);
  await expect.poll(async () => Math.abs((await prices(page))[0]! - next)).toBeLessThan(0.03);
  expect(await page.evaluate(() => (window as unknown as { saves: number }).saves)).toBe(1);
  expect(await lineAt(page, price)).toBe(0);
  await api(page, (alerts) => alerts.undo());
  expect(await prices(page)).toEqual([price]);
});

test('Escape, and an alert that fires during the drag, write nothing', async ({ page }) => {
  const price = await mountOne(page);
  await move(page, middle(), 200);
  await page.mouse.down();
  await move(page, middle(), 280, 5);
  await page.keyboard.press('Escape');
  await page.mouse.up();
  expect(await prices(page)).toEqual([price]);
  await expect.poll(() => lineAt(page, price)).toBeGreaterThan(20);

  await move(page, middle(), 200);
  await page.mouse.down();
  await move(page, middle(), 280, 5);
  await serve(page, [alertAt(price, { fired: { time: 1, price } })]);
  await move(page, middle(), 300, 3);
  await page.mouse.up();
  await nextFrame(page);
  expect(await page.evaluate(() => window.server.alerts)).toEqual([alertAt(price, { fired: { time: 1, price } })]);
});

test('beside its bell a drag moves the chart, and not the alert', async ({ page }) => {
  const price = await mountOne(page);
  const { rightOffset } = await shown(page);
  await drag(page, [150, 200], [250, 200]);
  expect((await shown(page)).rightOffset).not.toBe(rightOffset);
  expect(await prices(page)).toEqual([price]);
});

test('the menus pause and delete an alert, and add one at the price where they opened', async ({ page }) => {
  const price = await mountOne(page);
  const press = async (x: number, y: number, name: string | RegExp) => {
    await page.mouse.click(...(await at(page, x, y)), { button: 'right' });
    await page.waitForTimeout(550);
    await page.getByRole('menuitem', { name }).click();
    await nextFrame(page);
  };
  await press(middle(), 200, 'Pause');
  await expect.poll(() => page.evaluate(() => window.server.alerts[0]!.paused)).toBe(true);
  await expect.poll(() => lineAt(page, price)).toBe(0);
  const other = await priceAt(page, 300);
  await press(200, 300, /^Add alert at /);
  await page.waitForTimeout(550);
  await page.getByRole('button', { name: 'Save' }).click();
  await expect.poll(() => prices(page)).toEqual([price, expect.closeTo(other, 1)]);
  await expect.poll(() => api(page, ({ now }) => [now.active.length, now.pending.length])).toEqual([1, 0]);
  await press(200, 300, 'Delete');
  await expect.poll(() => prices(page)).toEqual([price]);
});

test('where a drawing stands too, the chart asks, and a drag moves nothing', async ({ page }) => {
  const price = await mountOne(page);
  await page.evaluate((price) => {
    const { alerts, contextMenu, drawings, drawingTools } = window.harness;
    const { bars } = window.probed;
    const modules = [
      alerts({
        color: '#ff00ff',
        source: { getAlerts: () => ({ alerts: window.server.alerts }), save: (change) => window.server.save(change) },
      }),
      drawings({ available: drawingTools }),
      contextMenu(),
      {
        name: 'probe',
        attach: (chart: ModuleChart) =>
          void chart.main.addLayer({ draw: (_: unknown, frame: Frame) => void (window.probed = frame) }),
      },
    ];
    window.chart.chart.update({ modules: modules as never });
    const own = (window.chart.chart.modules as unknown as { drawings: { add(drawing: object): void } }).drawings;
    own.add({ tool: 'horizontal-line', points: [{ time: bars.at(-20)!.time, price }] });
  }, price);
  await nextFrame(page);
  const height = () => page.evaluate((price) => window.probed.y(price), price);
  const y = await height();
  await drag(page, [middle(), y], [middle(), y + 60]);
  await nextFrame(page);
  expect(await prices(page)).toEqual([price]);
  // The drag has moved the chart.
  await page.mouse.click(...(await at(page, middle(), await height())));
  await expect(list(page).getByRole('menuitem', { name: /^Alert / })).toBeVisible();
  await expect(list(page).getByRole('menuitem')).toHaveCount(2);
});

test.describe('with a finger', () => {
  test.use({ hasTouch: true });
  test.beforeEach(({ page, browserName }) => giveFinger(page, browserName));

  test('the bell has room for a finger, and is not moved by a swipe beside it', async ({ page, browserName }) => {
    test.skip(browserName !== 'chromium', 'only Chromium has a real swipe');
    const price = await mountOne(page);
    const client = await page.context().newCDPSession(page);
    const swipe = async (from: [number, number], to: [number, number]) => {
      const [[x, y], [x2, y2]] = [await at(page, ...from), await at(page, ...to)];
      await client.send('Input.dispatchTouchEvent', { type: 'touchStart', touchPoints: [{ x, y }] });
      for (let i = 1; i <= 5; i++) {
        await client.send('Input.dispatchTouchEvent', {
          type: 'touchMove',
          touchPoints: [{ x: x + ((x2 - x) * i) / 5, y: y + ((y2 - y) * i) / 5 }],
        });
      }
      await nextFrame(page);
      await client.send('Input.dispatchTouchEvent', { type: 'touchEnd', touchPoints: [] });
      await nextFrame(page);
    };
    await swipe([120, 200], [220, 205]);
    expect(await prices(page)).toEqual([price]);
    // Other candles are in sight now, so the price stands at another height.
    const { y } = await heightOf(page, price);
    await swipe([middle(), y + 18], [middle(), y > 236 ? y - 62 : y + 98]);
    await expect.poll(async () => (await prices(page))[0]).not.toBe(price);
  });
});
