import type { TypeLayer } from '../../src/chart-types/define.ts';
import { resolveConfig } from '../../src/chart/config.ts';
import type { Frame } from '../../src/module-types.ts';
import { candleWidths } from '../../src/render/candles.ts';
import { DrawList } from '../../src/render/draw-list.ts';
import { createPainter } from '../../src/render/pane-painter.ts';
import { buildScene } from '../../src/render/scene.ts';
import { autoRange, PriceAxis, type PriceRange } from '../../src/scale/price-axis.ts';
import { xOfIndex } from '../../src/scale/view.ts';
import type { Bar } from '../../src/types.ts';
import { drawnRects } from './drawn.ts';
import { themeOf } from './fake-module.ts';

export const UP = 2;
export const DOWN = 3;
const theme = { ...themeOf('0'), up: String(UP), down: String(DOWN) };
const symbol = { id: 'AAPL', name: 'Apple', tickSize: 0.01, timezone: 'UTC', intervals: [] };

export interface TypeView {
  bars: readonly Bar[];
  from: number;
  to: number; // the bars from..to fill the pane
  barWidth: number;
  dpr: number;
  height: number;
  wicks?: boolean;
  complete?: boolean;
  range?: PriceRange; // default: that of the chart, without a margin
}

/** Bodies take 0.7 of a bar, as in a chart without options. */
const placesOf = ({ bars, from, to, barWidth }: TypeView) => ({
  width: (to - from + 1) * barWidth,
  view: { barWidth, rightOffset: to - bars.length + 1 },
});
const rangeOf = ({ bars, from, to }: TypeView, wanted: PriceRange | null = null) =>
  autoRange(bars, from, to, 0.01, 0, wanted);

/** The rectangles of a type in device pixels, drawn with the real painter into a DrawList. */
export function drawType(layer: TypeLayer, given: TypeView): ReturnType<typeof drawnRects> {
  const { bars, from, to, barWidth, dpr, height, wicks = true, complete = true } = given;
  layer.update?.({ bars, symbol, complete, interval: '1D', waited: 0 });
  const axis = new PriceAxis(given.range ?? rangeOf(given, layer.range?.(from, to)), height);
  const { width, view } = placesOf(given);
  const { wick, body } = candleWidths(barWidth, dpr, 0.7);
  const list = new DrawList();
  layer.draw(createPainter(list, { top: 0, width, height, dpr }, Number), {
    bars,
    from,
    to,
    width,
    height,
    legendHeight: 0,
    barWidth,
    theme,
    bodyWidth: body / dpr,
    wickWidth: wicks ? wick / dpr : 0,
    x: (index) => xOfIndex(view, width, bars.length, index),
    y: (price) => axis.y(price),
    value: () => NaN,
    index: () => NaN,
  });
  return drawnRects(list);
}

/** The candles of the chart itself in the same view, all of them filled. */
export function drawChart(given: TypeView): ReturnType<typeof drawnRects> {
  const { bars, from, to, dpr, height, wicks = true, range = rangeOf(given) } = given;
  const list = new DrawList();
  const input = {
    ...placesOf(given),
    dpr,
    bars,
    visible: { from, to },
    timeTicks: [],
    stale: false,
    panes: [{ top: 0, height, axis: new PriceAxis(range, height), ticks: [] }],
    colors: { grid: 1, text: 4, up: UP, down: DOWN },
    config: resolveConfig({ candles: { wicks, hollow: false }, lastPrice: false }),
  };
  buildScene(list, input, () => {});
  return drawnRects(list);
}

/**
 * What a type asks its painter for, in CSS pixels: `[x, y, width, height, color]`, without what is far below a pixel.
 * y(price) is 100 - price, and the first visible bar stands at x = 50.
 */
export function askedOf(layer: TypeLayer, bars: readonly Bar[], changes: Partial<Frame> = {}): number[][] {
  const [from, to] = [changes.from ?? 0, changes.to ?? bars.length - 1];
  const asked: number[][] = [];
  layer.update?.({ bars, symbol, complete: true, interval: '1D', waited: 0 });
  layer.draw(
    {
      rect: (...rect) => void asked.push(rect.map((each) => Math.round(Number(each) * 1e5) / 1e5)),
      line: () => void asked.push([]),
      fill: () => void asked.push([]),
      text() {},
      axisLabel: () => void asked.push([]),
    },
    {
      bars,
      from,
      to,
      width: 100,
      height: 100,
      legendHeight: 0,
      barWidth: 10,
      bodyWidth: 7,
      wickWidth: 1,
      theme,
      x: (index) => 50 + (index - from) * 10,
      y: (price) => 100 - price,
      value: (y) => 100 - y,
      index: (x) => Math.round((x - 50) / 10) + from,
      ...changes,
    },
  );
  return asked;
}
