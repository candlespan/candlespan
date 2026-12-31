import { drawnY } from '../scale/drawn-y.ts';
import type { PriceAxis } from '../scale/price-axis.ts';
import { xOfIndex, type View } from '../scale/view.ts';
import type { Bar } from '../types.ts';
import { candleWidths, drawCandles } from './candles.ts';
import type { DrawList } from './draw-list.ts';
import { clipToPane, toPixel } from './pane-painter.ts';
import { STALE_RGBA } from './theme.ts';

export interface ScenePane {
  top: number;
  height: number;
  axis: PriceAxis | null;
  ticks: readonly number[];
}

/** All lengths are CSS pixels, the shapes come out in device pixels. `width` is the plot without the axis. */
export interface SceneInput {
  width: number;
  dpr: number;
  bars: readonly Bar[];
  visible: { from: number; to: number } | null;
  view: View;
  panes: readonly ScenePane[]; // the main one with the candles first
  timeTicks: readonly { index: number }[];
  colors: { grid: number; text: number; up: number; down: number };
  stale: boolean;
  config: SceneConfig;
}

/** Which parts there are. What is off is `false`. */
export interface SceneConfig {
  readonly candles: { readonly width: number; readonly wicks: boolean; readonly hollow: boolean };
  readonly grid: false | { readonly vertical: boolean; readonly horizontal: boolean };
  readonly lastPrice: false | { readonly line: false | 'short' | 'full'; readonly color: 'text' | 'direction' };
}

/** Draws what modules add to a pane, below or above the candles. */
export type DrawLayers = (pane: number, order: 'below' | 'above') => void;

/** With `drawType` the candles are left out, and it is called in their place. */
export function buildScene(
  list: DrawList,
  input: SceneInput,
  drawLayers: DrawLayers,
  drawType: (() => void) | null = null,
): void {
  list.clear();
  const { dpr, bars, visible, view, width, colors } = input;
  const { candles, grid, lastPrice } = input.config;
  if (!visible) {
    return;
  }
  const right = Math.round(width * dpr);

  const { wick, body } = candleWidths(view.barWidth, dpr, candles.width);
  const xOf = (index: number) => toPixel(xOfIndex(view, width, bars.length, index) * dpr - wick / 2);

  const drawLastPrice = (startOf: (price: number, size: number) => number) => {
    if (!lastPrice || !lastPrice.line) {
      return;
    }
    const last = bars.at(-1)!;
    const direction = last.close >= last.open ? colors.up : colors.down;
    const color = input.stale ? STALE_RGBA : lastPrice.color === 'text' ? colors.text : direction;
    const isShort = lastPrice.line === 'short';
    const x = isShort ? xOf(bars.length - 1) + (body + wick) / 2 : 0;
    // Without its bar a short line would belong to another one.
    if (isShort && visible.to < bars.length - 1) {
      return;
    }
    if (x < right) {
      list.rect(x, startOf(last.close, wick), right - x, wick, color);
    }
  };

  for (const [i, { top, height, axis, ticks }] of input.panes.entries()) {
    // Nothing of it could be seen, and a module should not have to divide by such a height.
    if (!height) {
      continue;
    }
    const area = { top, width, height, dpr };
    const yOf = (value: number) => Math.round((top + drawnY(axis!, value)) * dpr);
    const bottom = Math.round((top + height) * dpr);
    // Where a shape of at least `size` pixels begins. At the lowest price of the pane that would be right below it.
    const startOf = (value: number, size: number) =>
      value < axis!.range.min ? yOf(value) : Math.min(yOf(value), bottom - size);

    clipToPane(list, area);
    if (grid && grid.horizontal) {
      for (const tick of ticks) {
        list.rect(0, yOf(tick), right, wick, colors.grid);
      }
    }
    // The clip keeps the panes above out of it.
    if (grid && grid.vertical) {
      for (const { index } of input.timeTicks) {
        list.rect(xOf(index), 0, wick, bottom, colors.grid);
      }
    }

    drawLayers(i, 'below');
    if (i === 0) {
      // Again, because a painter sets a clip of its own.
      clipToPane(list, area);
      if (drawType) {
        drawType();
      } else {
        drawCandles(list, input, { x: xOf, y: yOf, start: startOf });
      }
      clipToPane(list, area);
      drawLastPrice(startOf);
    }
    drawLayers(i, 'above');
  }
}
