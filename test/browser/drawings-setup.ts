import { expect, type Page } from '@playwright/test';
import type { Drawn } from '../../src/chart/pane-frame.ts';
import type { DrawingsApi } from '../../src/drawings.ts';
import type { AnyModule } from '../../src/module-types.ts';
import { nextFrame } from './chart-setup.ts';
import { layout, ready } from './input-setup.ts';
import type { MountOptions } from './page.ts';

/** Gives the chart the drawings after its other modules, and waits until it has the height that is left below the row with the button. */
export async function addDrawings(
  page: Page,
  all = false,
  magnet = false,
  place: 'top' | 'left' = 'top',
): Promise<void> {
  const { height, width } = await layout(page);
  await page.evaluate(
    ({ all, magnet, place }) => {
      const { drawings, drawingTools, trendLine } = window.harness;
      const modules: AnyModule[] = [];
      window.chart.chart.update({
        modules: [...modules, drawings({ available: all ? drawingTools : [trendLine], magnet, place }) as AnyModule],
      });
    },
    { all, magnet, place },
  );
  // On a machine that is busy WebKit can go without a frame for more than 5 s.
  const left = async () =>
    place === 'left' ? width - (await layout(page)).width : height - (await layout(page)).height;
  await expect.poll(left, { timeout: 15_000 }).toBeGreaterThan(0);
}

/** A chart that a trader can draw on, 800 by 500 with prices around 100. `all`: with every tool, in a menu. Without the magnet a point is where the pointer is. */
export async function mountDrawings(
  page: Page,
  options: MountOptions = {},
  all = false,
  magnet = false,
): Promise<void> {
  await ready(page, options);
  await addDrawings(page, all, magnet);
}

export const button = (page: Page) => page.getByRole('button', { name: 'Trend line' });
export const bar = (page: Page) => page.locator('[data-part=drawing-bar]');

/** Out of the menu of the selected drawing. */
export async function fromMenu(page: Page, name: string): Promise<void> {
  await bar(page).getByRole('button', { name: 'More', exact: true }).click();
  await page.getByRole('menuitem', { name, exact: true }).click();
}

/** Where the ends of each line are, the front one first, with whether it is selected. From the top left of the chart, in whole px. */
export async function lines(page: Page) {
  await nextFrame(page);
  return page.evaluate(() => {
    const { chart } = window.chart;
    const { now: state } = (chart.modules as unknown as { drawings: DrawingsApi }).drawings;
    const { drawn } = (chart as unknown as { picture: { drawn: Drawn } }).picture;
    const { bars, x, y } = drawn.frames[0]!;
    return state.drawings.map(({ drawing: { key, points } }) => ({
      ends: points.map(({ time, price }) => [x(bars.findIndex((bar) => bar.time === time)), y(price)].map(Math.round)),
      selected: key === state.selected,
    }));
  });
}

export const state = (page: Page) =>
  page.evaluate(() => {
    const { tool, points } = (window.chart.chart.modules as unknown as { drawings: DrawingsApi }).drawings.now;
    return { tool, points };
  });

/** The settings of the front line. */
export const inputs = (page: Page) =>
  page.evaluate(
    () => (window.chart.chart.modules as unknown as { drawings: DrawingsApi }).drawings.now.drawings[0]?.drawing.inputs,
  );
