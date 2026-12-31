import type { Page } from '@playwright/test';
import { PriceAxis } from '../../src/scale/price-axis.ts';
import type { PinnedOptions } from '../helpers/pinned.ts';
import { expectCandles, mount, nextFrame } from './chart-setup.ts';
import { layout } from './input-setup.ts';
import type { MountOptions } from './page.ts';

declare global {
  interface Window {
    pins: ReturnType<Window['harness']['pinned']>[];
  }
}

export type Pin = PinnedOptions & { value: number };

/** A chart with an element at each of these values, kept in window.pins. */
export async function mountPinned(
  page: Page,
  pins: Pin[] = [{ value: 105 }],
  options: MountOptions = {},
): Promise<void> {
  await mount(page, options);
  await page.evaluate((pins) => {
    window.pins = pins.map(({ value, ...options }) => window.harness.pinned(value, options));
    window.chart.chart.update({ modules: window.pins });
  }, pins);
  if (!options.pages && !options.hidden) {
    await expectCandles(page);
  }
  await nextFrame(page);
}

/** Where an element is in the chart, and whether it is seen. */
export const pin = (page: Page, index = 0) =>
  page.evaluate((index) => {
    const element = window.pins[index]!.seen.element!;
    const origin = window.chart.canvas('base').getBoundingClientRect();
    const { left, top, right, width, height } = element.getBoundingClientRect();
    const place = { left: left - origin.left, top: top - origin.top, right: right - origin.left, width, height };
    return { ...place, visible: getComputedStyle(element).visibility === 'visible' };
  }, index);

/** How far the middle of an element is from its value on the axis of its pane. */
export async function offBy(page: Page, { value, own }: Pin, index = 0): Promise<number> {
  await nextFrame(page);
  const { panes } = await layout(page);
  const { top, height, range } = panes[own ? 1 : 0]!;
  const place = await pin(page, index);
  return place.visible ? place.top + 10 - (top + new PriceAxis(range!, height).y(value)) : NaN;
}
