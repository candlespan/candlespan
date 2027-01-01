// What a screen reader says on its own about the rows of the legend: that something is missing, and no price with every
// tick.
import { expect, test, type Page } from '@playwright/test';
import { expectCandles, mount, nextFrame, open } from './chart-setup.ts';
import { rows } from './modules-setup.ts';

/** Keeps in window.spoken every text that comes into a live region of the chart. */
const listen = (page: Page) =>
  page.evaluate(() => {
    const spoken: string[] = [];
    Object.assign(window, { spoken });
    for (const region of window.chart.box.querySelectorAll('[role=status], [aria-live]')) {
      new MutationObserver(() => region.textContent && spoken.push(region.textContent)).observe(region, {
        childList: true,
        characterData: true,
        subtree: true,
      });
    }
  });

const spoken = (page: Page) => page.evaluate(() => (window as unknown as { spoken: string[] }).spoken);

/** Live prices one after the other, each in a frame of its own. */
async function tick(page: Page, ...closes: number[]): Promise<void> {
  for (const close of closes) {
    await page.evaluate((close) => {
      const last = window.harness.generateBars(120, { step: 86_400_000 }).at(-1)!;
      window.chart.feed.emit({ ...last, high: 200, low: 1, close });
    }, close);
    await nextFrame(page);
  }
}

test('an indicator and a module that fail while the chart is in use are said once, not with every price', async ({
  page,
}) => {
  await open(page);
  await page.evaluate(() => {
    const { mount, study, indicators, defineIndicator, sma } = window.harness;
    const check = (bars: readonly { close: number }[], limit: number) => {
      if (bars.at(-1)!.close > limit) {
        throw new Error('boom');
      }
    };
    const shaky = defineIndicator({
      ...sma,
      id: 'shaky',
      name: 'Shaky',
      calculate: (...args) => (check(args[0], 110), sma.calculate(...args)),
    });
    const nothing = { range: () => null, draw() {}, legend: () => null };
    const levels = study('levels', { layer: { ...nothing, update: ({ bars }) => check(bars, 120) } });
    window.chart = mount({
      chart: { modules: [indicators({ available: [shaky], initial: [{ id: 'shaky' }] }), levels] },
    });
  });
  await expectCandles(page);
  await listen(page);
  await tick(page, 100, 101);
  expect(await spoken(page)).toEqual([]);
  await tick(page, 111, 112, 113);
  expect((await rows(page))[0]).toBe('Shaky: error');
  expect(await spoken(page)).toEqual(['Shaky: error']);
  await tick(page, 121, 122, 123);
  expect((await rows(page)).sort()).toEqual(['Shaky: error', 'levels: error']);
  expect(await spoken(page)).toEqual(['Shaky: error', 'levels: error, Shaky: error']);
});

test('a row that is always shown is said when it comes, and never again for a price in it', async ({ page }) => {
  await open(page);
  await page.evaluate(() => {
    const { mount, study } = window.harness;
    let close = 0;
    const layer = {
      update: ({ bars }: { bars: readonly { close: number }[] }) => void ({ close } = bars.at(-1)!),
      range: () => null,
      draw() {},
      legend: () => (close > 100 ? { label: `Margin call at ${close}`, always: true, values: [] } : null),
    };
    window.chart = mount({ chart: { legend: false, modules: [study('margin', { layer })] } });
  });
  await expectCandles(page);
  await tick(page, 99);
  await listen(page);
  await tick(page, 98, 101, 102, 103);
  expect(await rows(page)).toEqual(['Margin call at 103']);
  expect(await spoken(page)).toEqual(['Margin call at 101']);
  // Nor can somebody who reads the page find the old one.
  await expect(page.getByText('Margin call at 101')).toHaveCount(0);
  await tick(page, 97, 104);
  expect(await spoken(page)).toEqual(['Margin call at 101', 'Margin call at 104']);
});

test('`onHeld` of a row without buttons: once when the mouse comes, once when it goes', async ({ page }) => {
  await mount(page);
  await page.evaluate(() => {
    const { harness, chart } = window;
    const held: boolean[] = [];
    const legend = harness.legendRows(() => ({
      label: 'mine',
      values: [],
      onHeld: (isHeld) => void held.push(isHeld),
    }));
    harness.setPanes(chart.chart, [{ layers: [{ draw() {}, legend }] }]);
    Object.assign(window, { held });
  });
  const { x, y } = (await page.getByText('mine', { exact: true }).boundingBox())!;
  for (const by of [5, 7, 300]) {
    await page.mouse.move(x + by, y + 5);
  }
  expect(await page.evaluate(() => (window as unknown as { held: boolean[] }).held)).toEqual([true, false]);
});
