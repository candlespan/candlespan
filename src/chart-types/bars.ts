import type { Frame, Painter } from '../module-types.ts';
import { drawnY } from '../scale/drawn-y.ts';
import type { Bar } from '../types.ts';
import { defineChartType, type ChartTypeDefinition } from './define.ts';

/** Marks a text for the test that looks for missing translations. The chart translates it when it shows it. */
const text = (english: string) => english;

function drawBar(painter: Painter, frame: Frame, x: number, { open, high, low, close }: Bar): void {
  const { height, bodyWidth, wickWidth, theme } = frame;
  const thick = wickWidth || 1;
  const color = close >= open ? theme.up : theme.down;
  /** Where a tick begins. The lowest price of the pane has the last pixels in it, as the line of the last price has. */
  const place = (price: number) => {
    const y = drawnY(frame, price);
    return y > height ? y : Math.min(y, height - thick);
  };
  const [left, top] = [x - thick / 2, place(high)];
  painter.rect(left, top, thick, place(low) - top + thick, color);
  const arm = (bodyWidth - thick) / 2;
  // The 1 px without wicks can be a broken number of device pixels, and in less room the stem could hide a tick.
  if (wickWidth ? arm <= 0 : arm < 1) {
    return;
  }
  painter.rect(left - arm, place(open), arm, thick, color);
  painter.rect(left + thick, place(close), arm, thick, color);
}

/** From high to low, with a tick at the open on the left and one at the close on the right. */
export const bars: ChartTypeDefinition<'bars'> = /* @__PURE__ */ defineChartType({
  id: 'bars',
  name: text('Bars'),
  icon: 'M8 4v16M4 8h4M8 16h4M17 3v14M13 14h4M17 6h4',
  layer: () => ({
    draw(painter, frame) {
      for (let i = frame.from; i <= frame.to; i++) {
        drawBar(painter, frame, frame.x(i), frame.bars[i]!);
      }
    },
  }),
});
