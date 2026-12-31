import type { Frame, Painter } from '../module-types.ts';
import { drawnY } from '../scale/drawn-y.ts';
import type { Bar } from '../types.ts';

export type Prices = Pick<Bar, 'open' | 'high' | 'low' | 'close'>;

/** A candle as the chart draws its own: the same device pixels. */
export function drawCandle(painter: Painter, frame: Frame, index: number, prices: Prices, color: string): void {
  const { height, bodyWidth, wickWidth } = frame;
  const { open, high, low, close } = prices;
  const shape = (width: number, upper: number, lower: number) => {
    const start = drawnY(frame, upper);
    if (start > height) {
      return;
    }
    // A flat one at the lower edge of the pane begins above it, and has a height, or the painter would not draw it.
    const top = Math.min(start, height - 2e-9);
    // The painter keeps the last pixel of a shape in the pane only if it ends there. Further up the difference below can
    // be off by a float error, and the clip does it.
    const end = drawnY(frame, lower);
    const bottom = top > height / 2 ? Math.min(end, height) : end;
    painter.rect(frame.x(index) - width / 2, top, width, bottom - top || 1e-9, color);
  };
  if (wickWidth) {
    shape(wickWidth, high, low);
  }
  // The body of a thin candle is as wide as its wick, and the chart leaves it out.
  if (bodyWidth > wickWidth) {
    shape(bodyWidth, Math.max(open, close), Math.min(open, close));
  }
}
