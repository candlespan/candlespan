// Where a menu was opened: an alert or an order that a page makes there gets this price.
import { expect, test } from 'vitest';
import { inChart, inWindow, placeAt, type MenuControls, type MenuInput } from '../../../src/context-menu/place.ts';
import { LINE, drawnOf } from '../../helpers/drawings/frames.ts';

/** A plot from y 20 on, where 60 stands at its top and a price is 15 px high. Bar 89 stands at x 445. */
function at(
  y: number,
  {
    area = 'plot',
    tickSize = 0.01 as number | null,
    crosshair = null as { y: number } | null,
    x = 445,
    isDrawn = true,
  } = {},
) {
  const drawn = drawnOf();
  drawn.layout.panes[0]!.top = 20;
  const controls = {
    areaAt: () => area,
    crosshair,
    chart: { data: { symbol: tickSize && { tickSize } } },
  } as unknown as MenuControls;
  return placeAt({ chart: { drawn: () => (isDrawn ? drawn : null) } } as unknown as MenuInput, controls, { x, y });
}

test('the price below the pointer, on a tick, and the bar', () => {
  expect(at(170)).toEqual({ area: 'plot', price: 50, time: LINE[0].time });
  expect([at(171).price, at(171, { tickSize: 0.25 }).price, at(177, { tickSize: 0.25 }).price]).toEqual([
    49.93, 50, 49.5,
  ]);
  expect(at(171, { tickSize: null }).price).toBeCloseTo(49.9333, 3);
});

test('the crosshair within the same pixel says the exact price, one farther away does not', () => {
  expect(at(170, { crosshair: { y: 170.6 } }).price).toBe(49.96);
  expect(at(170, { crosshair: { y: 171 } }).price).toBe(50);
});

test('an axis has no time, a pane below has no price, and right of the last bar there is no bar', () => {
  expect(at(170, { area: 'price-axis' })).toEqual({ area: 'price-axis', price: 50, time: null });
  expect(at(170, { area: 'pane-axis' })).toEqual({ area: 'pane-axis', price: null, time: null });
  expect(at(170, { area: 'pane' })).toEqual({ area: 'pane', price: null, time: LINE[0].time });
  expect(at(170, { x: 595 })).toEqual({ area: 'plot', price: 50, time: null });
  expect(at(170, { isDrawn: false })).toEqual({ area: 'plot', price: null, time: null });
});

test('a chart that the page has made half as large', () => {
  const root = {
    offsetWidth: 600,
    offsetHeight: 300,
    getBoundingClientRect: () => ({ left: 10, top: 20, width: 300, height: 150 }),
  } as HTMLElement;
  expect(inWindow(root, { x: 100, y: 60 })).toEqual({ clientX: 60, clientY: 50 });
  expect(inChart(root, { clientX: 60, clientY: 50 })).toEqual({ x: 100, y: 60 });
});
