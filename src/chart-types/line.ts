import type { Frame } from '../module-types.ts';
import { drawnY } from '../scale/drawn-y.ts';
import { defineChartType, type ChartTypeDefinition } from './define.ts';

/** Marks a text for the test that looks for missing translations. The chart translates it when it shows it. */
const text = (english: string) => english;

/** How much of its color the area has at the top of the pane. */
const OPACITY = 0.26;

/** x0, y0, x1, y1, ... of the closes, with one bar more at both ends, so the line goes to the edges. */
export function closesOf(frame: Frame): number[] {
  const { bars, from, to } = frame;
  const first = Math.max(0, from - 1);
  const points = bars.slice(first, to + 2).flatMap(({ close }, i) => [frame.x(first + i), drawnY(frame, close)]);
  // A line from a point to itself is a dot.
  return bars.length === 1 ? [...points, ...points] : points;
}

/** Through the closes. */
export const line: ChartTypeDefinition<'line'> = /* @__PURE__ */ defineChartType({
  id: 'line',
  name: text('Line'),
  icon: 'M3 17l6-7 5 4 7-9',
  layer: ({ color, lineWidth }) => ({
    draw: (painter, frame) => painter.line(closesOf(frame), lineWidth, color ?? frame.theme.text),
  }),
});

/** Through the closes too. What is below it fades by the height in the pane, and is gone at the lower edge. */
export const area: ChartTypeDefinition<'area'> = /* @__PURE__ */ defineChartType({
  id: 'area',
  name: text('Area'),
  icon: 'M3 15l6-7 5 4 7-8M3 20h18M7 20v-5M12 20v-4M17 20v-7',
  layer: ({ color, lineWidth }) => ({
    draw(painter, frame) {
      const { height, theme } = frame;
      const css = color ?? theme.text;
      const closes = closesOf(frame);
      const bottom = closes.map((each, i) => (i % 2 ? height : each));
      painter.fill(closes, bottom, css, OPACITY, { full: 0, none: height });
      painter.line(closes, lineWidth, css);
    },
  }),
});
