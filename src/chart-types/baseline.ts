import type { Frame } from '../module-types.ts';
import { drawnY } from '../scale/drawn-y.ts';
import { defineChartType, type ChartTypeDefinition } from './define.ts';
import { closesOf } from './line.ts';

/** Marks a text for the test that looks for missing translations. The chart translates it when it shows it. */
const text = (english: string) => english;

/** How much of their color the two areas have. */
const OPACITY = 0.16;

/** Of the level, in CSS pixels: 2 painted, 3 free. */
const DASH = 2;
const DASHES = 5;

/**
 * The line `points` with a point more wherever it meets the level, and what of it lies on each side. A run on the other
 * side is one point without a place, which leaves a gap. A point at the level itself is above.
 */
function split(points: readonly number[], level: number): { all: number[]; above: number[]; below: number[] } {
  const all: number[] = [],
    above: number[] = [],
    below: number[] = [];
  for (let i = 0; i < points.length; i += 2) {
    const [x, y] = [points[i]!, points[i + 1]!];
    const [x0, y0] = i ? [points[i - 2]!, points[i - 1]!] : [x, y];
    if (y <= level !== y0 <= level) {
      const meeting = [x0 + ((level - y0) / (y - y0)) * (x - x0), level];
      for (const list of [all, above, below]) {
        list.push(...meeting);
      }
    }
    const [own, other] = y <= level ? [above, below] : [below, above];
    all.push(x, y);
    own.push(x, y);
    if (!Number.isNaN(other.at(-1))) {
      other.push(NaN, NaN);
    }
  }
  return { all, above, below };
}

/** Through the closes, in one color above a price and in another one below it. */
export const baseline: ChartTypeDefinition<'baseline'> = /* @__PURE__ */ defineChartType({
  id: 'baseline',
  name: text('Baseline'),
  icon: 'M3 13h2M9 13h2M15 13h2M20 13h1M3 17c3 0 4-9 8-9s4 9 7 9 2-4 3-5',
  level: true,
  // The level does not count in the range: an entry far away would make the prices flat.
  layer: ({ color, lineWidth, level: price }) => ({
    draw(painter, frame: Frame) {
      const { theme, width } = frame;
      const closes = closesOf(frame);
      if (price === null) {
        return painter.line(closes, lineWidth, color ?? theme.text);
      }
      const level = drawnY(frame, price);
      const { all, above, below } = split(closes, level);
      const sides = [
        { own: above, css: theme.up, clamp: Math.min },
        { own: below, css: theme.down, clamp: Math.max },
      ].filter(({ own }) => own.some(Number.isFinite));
      const flat = all.map((each, i) => (i % 2 ? level : each));
      for (const { css, clamp } of sides) {
        painter.fill(
          all.map((each, i) => (i % 2 ? clamp(each, level) : each)),
          flat,
          css,
          OPACITY,
        );
      }
      for (let x = 0; x < width; x += DASHES) {
        painter.rect(x, level, DASH, 1, color ?? theme.text);
      }
      for (const { own, css } of sides) {
        painter.line(own, lineWidth, css);
      }
    },
  }),
});
