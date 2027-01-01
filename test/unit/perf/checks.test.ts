import { expect, test } from 'vitest';
import { legendRows } from '../../../src/legend-rows.ts';
import type { Frame, Layer, Painter } from '../../../src/module-types.ts';
import type { ChartState } from '../../../src/types.ts';
import { checkLayers, checkLive, checkVisibleBars } from '../../perf/checks.ts';
import type { Internals } from '../../perf/setup.ts';
import { bar } from '../../helpers/bars.ts';

const pictureOf = (from: number, to: number): Internals['picture'] => ({
  draw() {},
  drawNow() {},
  layout: { width: 100, visible: { from, to } },
});

test('the number of visible bars may be off by a twentieth', () => {
  expect(checkVisibleBars({ picture: pictureOf(1, 950) }, 1000)).toBe(950);
  expect(checkVisibleBars({ picture: pictureOf(1, 1050) }, 1000)).toBe(1050);
  expect(() => checkVisibleBars({ picture: pictureOf(1, 949) }, 1000)).toThrow('949 bars are visible and not 1000');
  expect(() => checkVisibleBars({ picture: pictureOf(1, 1051) }, 1000)).toThrow('1051 bars are visible and not 1000');
});

test('a chart that shows nothing has no visible bars', () => {
  const empty = { ...pictureOf(0, 0), layout: null };
  expect(() => checkVisibleBars({ picture: empty }, 1000)).toThrow('0 bars are visible');
});

test('a live chart shows its newest bar, and says how many are new', () => {
  const state = { live: true } as ChartState;
  const loader = { bars: [bar(1), bar(2), bar(3)] };
  expect(checkLive({ state, loader, picture: pictureOf(0, 2) }, 1)).toBe(2);
  expect(() => checkLive({ state, loader, picture: pictureOf(0, 1) }, 1)).toThrow('the newest bar is not visible');
  expect(() => checkLive({ state: { ...state, live: false }, loader, picture: pictureOf(0, 2) }, 1)).toThrow(
    'not live',
  );
});

test('a bar that came after the last frame is no failure', () => {
  const picture = pictureOf(0, 1);
  picture.drawNow = () => void (picture.layout = { width: 100, visible: { from: 0, to: 2 } });
  const chart = { state: { live: true } as ChartState, loader: { bars: [bar(1), bar(2), bar(3)] }, picture };
  expect(checkLive(chart, 2)).toBe(1);
});

/** A chart of 100 bars in a pane of 100 x 50, as far as the check looks at it. */
function chartWith(layers: Layer[], shown = pictureOf(0, 99)) {
  const painter: Painter = { rect() {}, line() {}, fill() {}, axisLabel() {}, text() {} };
  const frame = { from: 0, to: 99, width: 100, height: 50 } as Frame;
  // As in the host: the check has to replace the function of the layer that the chart draws.
  const drawNow = () => layers.forEach((layer) => layer.draw(painter, frame));
  return { host: { panes: [{ layers }] }, picture: { ...shown, drawNow } };
}

const layerOf = (label: string, draw: Layer['draw']): Layer => ({
  draw,
  legend: legendRows(() => ({ label, values: [] })),
});
/** With a line of so many points, one for each bar from the left. */
const withLine = (count: number, y: number, left = 0) => {
  const points = Array.from({ length: count }, (_, i) => [left + i, y]).flat();
  return layerOf('SMA 20', (painter) => painter.line(points, 1, 'red'));
};

test('a layer that paints columns or a line for every bar passes', () => {
  const columns = layerOf('Volume', (painter) => {
    for (let i = 0; i < 100; i++) {
      painter.rect(i, 40, 1, 10, 'red');
    }
  });
  expect(() => checkLayers(chartWith([columns, withLine(96, 10)]), { Volume: 1, 'SMA 20': 1 })).not.toThrow();
});

test.each([
  ['is missing', [], 0],
  ['paints nothing', [layerOf('SMA 20', () => {})], 0],
  ['paints too few bars', [withLine(95, 10)], 95],
  ['has no values', [withLine(100, NaN)], 0],
  ['paints above its pane', [withLine(100, -1)], 0],
  ['paints below its pane', [withLine(100, 51)], 0],
  ['paints left of its pane', [withLine(100, 10, -101)], 0],
  ['paints right of its pane', [withLine(100, 10, 101)], 0],
])('a layer that %s does not pass', (_, layers, values) => {
  expect(() => checkLayers(chartWith(layers), { 'SMA 20': 1 })).toThrow(`SMA 20 painted ${values} of 100 values`);
});

test('a layer does not pass without one of its plots', () => {
  const macd = (...heights: number[]) =>
    layerOf('MACD', (painter) => {
      for (const y of heights) {
        painter.line(Array.from({ length: 100 }, (_, i) => [i, y]).flat(), 1, 'red');
      }
    });
  expect(() => checkLayers(chartWith([macd(10, 20, 30)]), { MACD: 3 })).not.toThrow();
  expect(() => checkLayers(chartWith([macd(10, 20)]), { MACD: 3 })).toThrow('MACD painted 200 of 300 values');
});

test('a chart without visible bars does not pass', () => {
  const nothing = { ...pictureOf(0, 99), layout: { width: 100, visible: null } };
  expect(() => checkLayers(chartWith([layerOf('SMA 20', () => {})], nothing), { 'SMA 20': 1 })).toThrow(
    'for 0 visible bars',
  );
});
