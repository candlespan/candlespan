import { expect, type Page } from '@playwright/test';
import type { FrameLayout } from '../../src/chart/frame-layout.ts';
import { expectCandles, mount, nextFrame } from './chart-setup.ts';
import type { MountOptions } from './page.ts';

/** The plot of the default 800 by 500 chart with prices around 100. `ready` measures the width: that of the prices depends on the font. */
export const PLOT = { width: 744, height: 472 };

export async function ready(page: Page, options: MountOptions = {}): Promise<void> {
  await mount(page, options);
  await expectCandles(page);
  PLOT.width = (await layout(page)).width;
}

/** What the chart shows, read from its internals. */
export async function shown(page: Page) {
  await nextFrame(page);
  return page.evaluate(() => {
    const { viewState, picture, controls } = window.chart.chart as unknown as {
      viewState: { shown: { barWidth: number; rightOffset: number }; manualRange: { min: number; max: number } | null };
      picture: { layout: { panes: { axis: { range: { min: number; max: number } } | null }[] } };
      controls: { crosshair: { x: number; y: number } | null };
    };
    const { barWidth, rightOffset } = viewState.shown;
    const range = picture.layout.panes[0]!.axis?.range ?? null;
    // Null without a visible bar. The specs that read its ends have bars.
    return { barWidth, rightOffset, manual: viewState.manualRange, range: range!, crosshair: controls.crosshair };
  });
}

/** Size and place of the panes, and their axes. */
export const layout = (page: Page) =>
  page.evaluate(() => {
    const { picture } = window.chart.chart as unknown as { picture: { layout: FrameLayout } };
    const { width, height, panes } = picture.layout;
    return {
      width,
      height,
      panes: panes.map(({ top, height, axis, ticks }) => ({ top, height, range: axis?.range ?? null, ticks })),
    };
  });

/** The fractional bar index at x, for the default 120 bars. */
export function indexAt(view: { barWidth: number; rightOffset: number }, x: number): number {
  return 119 + view.rightOffset + 0.5 - (PLOT.width - x) / view.barWidth;
}

/** Viewport coordinates of a point of the chart. */
export async function at(page: Page, x: number, y: number): Promise<[number, number]> {
  // Not by its role: an element of a module can be a group too.
  const box = (await page.locator('[aria-roledescription]').boundingBox())!;
  return [box.x + x, box.y + y];
}

export async function move(page: Page, x: number, y: number, steps = 1): Promise<void> {
  await page.mouse.move(...(await at(page, x, y)), { steps });
}

export async function drag(page: Page, from: [number, number], to: [number, number]): Promise<void> {
  await move(page, ...from);
  await page.mouse.down();
  await move(page, ...to, 5);
  await page.mouse.up();
}

export async function wheel(page: Page, x: number, y: number, deltaX: number, deltaY: number): Promise<void> {
  const before = JSON.stringify(await shown(page));
  await move(page, x, y);
  await page.mouse.wheel(deltaX, deltaY);
  // Playwright does not wait for the wheel event to be handled.
  await expect
    .poll(async () => JSON.stringify({ ...(await shown(page)), crosshair: JSON.parse(before).crosshair }))
    .not.toBe(before);
}
