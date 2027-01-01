import type { Frame, Painter } from '../module-types.ts';
import { drawnY } from '../scale/drawn-y.ts';
import { drawCandle, type Prices } from './candle.ts';
import { defineChartType, type ChartTypeDefinition } from './define.ts';

/** Marks a text for the test that looks for missing translations. The chart translates it when it shows it. */
const text = (english: string) => english;

/**
 * For a close above the open. Its outside is that of `drawCandle`, and nothing is painted in the hole or twice. Only a
 * price exactly on half a pixel of the screen, at a density such as 1.5, can move an edge by one pixel: the painter
 * rounds each rectangle by itself.
 */
function drawHollow(painter: Painter, frame: Frame, index: number, prices: Prices, color: string): void {
  const { height, bodyWidth, wickWidth } = frame;
  const thick = wickWidth || 1;
  const top = drawnY(frame, prices.close);
  const bottom = drawnY(frame, prices.open);
  // A body of three wicks has room, also after a float error.
  const room = 3 * thick - 1e-6;
  // Of one that the pane cuts within its upper edge only that can be seen, and `drawCandle` keeps its last pixel.
  if (bodyWidth < room || bottom - top < room || top > height - thick) {
    drawCandle(painter, frame, index, prices, color);
    return;
  }
  const x = frame.x(index);
  const [left, right] = [x - bodyWidth / 2, x + bodyWidth / 2];
  const [from, to] = [top + thick, bottom - thick];
  const half = (bodyWidth - wickWidth) / 2;
  // Each wick goes through its edge. Outside of it, one that is shorter than a pixel would still get a pixel of its own.
  const wick = (upper: number, lower: number) =>
    painter.rect(x - wickWidth / 2, upper, wickWidth, lower - upper, color);
  if (wickWidth) {
    wick(drawnY(frame, prices.high), from);
  }
  for (const edge of [top, to]) {
    painter.rect(left, edge, half, thick, color);
    painter.rect(right - half, edge, half, thick, color);
  }
  painter.rect(left, from, thick, to - from, color);
  painter.rect(right - thick, from, thick, to - from, color);
  if (wickWidth) {
    wick(to, drawnY(frame, prices.low));
  }
}

/** The color tells the close against the close before, the hole that it is above its own open. */
export const hollowCandles: ChartTypeDefinition<'hollow-candles'> = /* @__PURE__ */ defineChartType({
  id: 'hollow-candles',
  name: text('Hollow candles'),
  icon: 'M8 3v4M8 16v5M5 7h6v9H5zM17 3v6M17 17v4M14 9h6v8h-6zM14 12h6M14 14.5h6',
  layer: () => {
    // The close before the first bar can arrive with the older ones, and change its color.
    let first = 0;
    let missing = false;
    return {
      history: 1,
      update({ complete }) {
        first = complete ? 0 : 1;
      },
      draw(painter, frame) {
        const { bars, to, theme } = frame;
        const from = Math.max(frame.from, first);
        missing = from > frame.from;
        for (let i = from; i <= to; i++) {
          const bar = bars[i]!;
          const before = bars[i - 1]?.close ?? bar.open;
          const draw = bar.close > bar.open ? drawHollow : drawCandle;
          draw(painter, frame, i, bar, bar.close >= before ? theme.up : theme.down);
        }
      },
      // So nobody takes the bar after it for the first one.
      legend: () =>
        missing ? { key: 'loading', label: text('Loading older prices'), values: [], always: true } : null,
    };
  },
});
