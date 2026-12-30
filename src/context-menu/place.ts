import { toTick } from '../scale/price-labels.ts';
import type { OwnMenus, Point } from '../menu-rules.ts';
import type { MenuPlace } from '../module-types.ts';

type Started = Parameters<OwnMenus['start']>;
export type MenuInput = Started[0];
export type MenuControls = Started[1];

export function placeAt(input: MenuInput, controls: MenuControls, { x, y }: Point): MenuPlace {
  const area = controls.areaAt(x, y);
  const drawn = input.chart.drawn();
  const frame = drawn?.frames[0];
  const isMain = area === 'plot' || area === 'price-axis';
  // The event of a menu has whole pixels only, and it must not say another price than the crosshair.
  const { crosshair } = controls;
  const height = crosshair && Math.abs(crosshair.y - y) < 1 ? crosshair.y : y;
  const price = frame && isMain ? frame.value(height - drawn!.layout.panes[0]!.top) : NaN;
  const time = area === 'price-axis' || area === 'pane-axis' ? undefined : frame?.bars[frame.index(x)]?.time;
  const tick = controls.chart.data.symbol?.tickSize;
  return Object.freeze({
    area,
    price: Number.isFinite(price) ? (tick ? toTick(price, tick) : price) : null,
    time: time ?? null,
  });
}

/** The place in the window of a point in the chart, which an ancestor can have made larger or smaller. */
export function inWindow(root: HTMLElement, { x, y }: Point): { readonly clientX: number; readonly clientY: number } {
  const { left, top, width, height } = root.getBoundingClientRect();
  return {
    clientX: left + (x * width) / (root.offsetWidth || 1),
    clientY: top + (y * height) / (root.offsetHeight || 1),
  };
}

/** The other way round. */
export function inChart(
  root: HTMLElement,
  { clientX, clientY }: { readonly clientX: number; readonly clientY: number },
): Point {
  const { left, top, width, height } = root.getBoundingClientRect();
  return {
    x: ((clientX - left) * root.offsetWidth) / (width || 1),
    y: ((clientY - top) * root.offsetHeight) / (height || 1),
  };
}
