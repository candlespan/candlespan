// Modules whose code is loaded while the chart is there already.
import { expect, test, type Page } from '@playwright/test';
import type { ChartModule } from '../../src/module-types.ts';
import { colored, expectCandles, nextFrame, open } from './chart-setup.ts';
import { errors, rows } from './modules-setup.ts';

declare global {
  interface Window {
    /** Entries of the list, and what their promises are waiting for. */
    lazy: { entry: () => Promise<ChartModule>; arrive(): void; fail(): void }[];
  }
}

/** A chart with this many lazy studies in a list, named a, b and so on. Their code is still on its way. */
async function mountLazy(page: Page, amount = 1, hidden = false): Promise<void> {
  await open(page);
  await page.evaluate(
    ({ amount, hidden }) => {
      const { harness } = window;
      window.studies = ['a', 'b', 'c'].slice(0, amount).map((name) => {
        return harness.study(name, { element: Object.assign(document.createElement('input'), { id: name }) });
      });
      window.lazy = window.studies.map((module) => {
        const end = { arrive() {}, fail() {} };
        const loading = new Promise<ChartModule>((resolve, reject) => {
          Object.assign(end, { arrive: () => resolve(module), fail: () => reject(new Error('404')) });
        });
        return { entry: () => loading, ...end };
      });
      window.chart = harness.mount({ hidden, chart: { modules: window.lazy.map(({ entry }) => entry) } });
    },
    { amount, hidden },
  );
}

const elements = (page: Page) =>
  page.evaluate(() => [...window.chart.box.querySelectorAll('[data-part=top-row] > *')].map(({ id }) => id));

const lives = (page: Page) => page.evaluate(() => window.studies.map(({ seen }) => [seen.attached, seen.cleaned]));

test('the chart draws before the code arrives', async ({ page }) => {
  await mountLazy(page, 2);
  await expectCandles(page);
  await nextFrame(page);
  expect([await rows(page), await elements(page), await colored(page, '#ffff00')]).toEqual([[], [], 0]);
  // The second one first: the places in the list count.
  await page.evaluate(() => window.lazy[1]!.arrive());
  await nextFrame(page);
  expect(await rows(page)).toEqual([expect.stringMatching(/^b\d/)]);
  await page.evaluate(() => window.lazy[0]!.arrive());
  await nextFrame(page);
  expect(await rows(page)).toEqual([expect.stringMatching(/^a\d/), expect.stringMatching(/^b\d/)]);
  expect(await elements(page)).toEqual(['a', 'b']);
  expect(await colored(page, '#ffff00')).toBeGreaterThan(0);
  expect(await lives(page)).toEqual([
    [1, 0],
    [1, 0],
  ]);
  expect(await errors(page)).toEqual([]);
});

test('removed, or the chart destroyed, while loading', async ({ page }) => {
  await mountLazy(page, 2);
  await expectCandles(page);
  await page.evaluate(() => {
    const [first, second] = window.lazy;
    window.chart.chart.update({ modules: [second!.entry] });
    first!.arrive();
  });
  await nextFrame(page);
  await page.evaluate(() => {
    window.chart.chart.destroy();
    window.lazy[1]!.arrive();
  });
  await nextFrame(page);
  expect(await lives(page)).toEqual([
    [0, 0],
    [0, 0],
  ]);
  expect(await page.evaluate(() => window.chart.box.children.length)).toBe(0);
  expect(await errors(page)).toEqual([]);
});

test('code that cannot be loaded is named in the legend, and a new function tries again', async ({ page }) => {
  await mountLazy(page, 2);
  await expectCandles(page);
  await page.evaluate(() => {
    window.lazy[0]!.fail();
    window.lazy[1]!.arrive();
  });
  await nextFrame(page);
  expect(await rows(page)).toEqual(['module: error', expect.stringMatching(/^b\d/)]);
  expect(await errors(page)).toEqual(['module-failed A module could not be loaded: 404']);
  await page.evaluate(() => {
    const { chart, lazy, studies } = window;
    chart.chart.update({ modules: [() => Promise.resolve(studies[0]!), lazy[1]!.entry] });
  });
  await nextFrame(page);
  expect(await rows(page)).toEqual([expect.stringMatching(/^a\d/), expect.stringMatching(/^b\d/)]);
  expect(await lives(page)).toEqual([
    [1, 0],
    [1, 0],
  ]);
  expect(await errors(page)).toHaveLength(1);
});

test('code that arrives while the chart is hidden: the first picture has it', async ({ page }) => {
  await mountLazy(page, 1, true);
  await expect(page.locator('[data-part=legend]')).toContainText(/C(lose)?\s\d/);
  await page.evaluate(() => window.lazy[0]!.arrive());
  await nextFrame(page);
  expect(await rows(page)).toEqual([]);
  const first = await page.evaluate(async () => {
    const { chart, harness, studies } = window;
    chart.box.style.display = '';
    // The resize is drawn before the next paint, so in the frame after this one it has to be there.
    await new Promise(requestAnimationFrame);
    await new Promise(requestAnimationFrame);
    const count = (hex: string) => harness.count(chart.canvas('base'), hex) > 0;
    return [count('#00ff00'), count('#ffff00'), studies[0]!.seen.mixed];
  });
  expect(first).toEqual([true, true, 0]);
  expect(await rows(page)).toEqual([expect.stringMatching(/^a\d/)]);
});
