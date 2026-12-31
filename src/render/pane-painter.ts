import type { Painter, TextLook } from '../module-types.ts';
import type { DrawList } from './draw-list.ts';

/** A pane in CSS pixels. */
export interface PaneArea {
  top: number;
  width: number;
  height: number;
  dpr: number;
}

/** What a module wrote in a pane. */
export interface PlacedText {
  readonly area: PaneArea;
  readonly x: number;
  readonly y: number; // from the top of the pane
  readonly text: string;
  readonly look: TextLook;
}

/** Until the next clip, nothing reaches out of the pane. */
export function clipToPane(list: DrawList, { top, width, height, dpr }: PaneArea): void {
  const paneTop = Math.round(top * dpr);
  list.clip(0, paneTop, Math.round(width * dpr), Math.round((top + height) * dpr) - paneTop);
}

/**
 * The device pixel where an edge along x goes. The same edge reached by two ways of computing, as by the candles and by a
 * module with `bodyWidth`, can lie on half a pixel and differ only by a float error, so halves go up with room for it.
 */
export function toPixel(value: number): number {
  return Math.round(value + 1e-6);
}

/** `color` reads a CSS color as 0xAABBGGRR and throws for one it cannot read. `label` gets the labels on the axis, `write` the texts in the pane. */
export function createPainter(
  list: DrawList,
  area: PaneArea,
  color: (css: string) => number,
  label: Painter['axisLabel'] = () => {},
  write: (text: PlacedText) => void = () => {},
): Painter {
  const { top, dpr } = area;
  // Before every shape: others draw into the same list in between.
  const clip = () => clipToPane(list, area);

  const paint = (css: string, opacity: number) => {
    const rgba = color(css);
    // Not a number from 0 to 1 would paint garbage.
    if (!(typeof opacity === 'number' && opacity >= 0 && opacity <= 1)) {
      throw new TypeError(`Invalid opacity: ${String(opacity)}`);
    }
    return ((rgba & 0xffffff) | (Math.round((rgba >>> 24) * opacity) << 24)) >>> 0;
  };

  /** Both edges snap, so neighbours always meet. A thin rectangle stays visible. */
  const snap = (start: number, size: number, round: (value: number) => number): [start: number, size: number] => {
    // As in a canvas. Leaving it out would hide a column below its zero line.
    if (size < 0) {
      return snap(start + size, -size, round);
    }
    const first = round(start * dpr);
    return [first, size === 0 ? 0 : Math.max(1, round((start + size) * dpr) - first)];
  };

  return {
    rect(x, y, width, height, css, opacity = 1) {
      const rgba = paint(css, opacity);
      clip();
      // Each as the candles round: x with `toPixel`, y like their prices.
      const [left, w] = snap(x, width, toPixel);
      const [up, h] = snap(top + y, height, Math.round);
      // The one pixel of a thin rectangle at the lower edge would be the first one below the pane.
      const lowest = Math.round((top + area.height) * dpr) - h;
      const inside = Math.max(y, y + height) <= area.height;
      list.rect(left, inside && up > lowest ? lowest : up, w, h, rgba);
    },
    line(points, width, css, opacity = 1) {
      const rgba = paint(css, opacity);
      clip();
      // The list leaves out what is not finite, which makes the gaps.
      for (let i = 0; i + 3 < points.length; i += 2) {
        list.segment(
          points[i]! * dpr,
          (top + points[i + 1]!) * dpr,
          points[i + 2]! * dpr,
          (top + points[i + 3]!) * dpr,
          width * dpr,
          rgba,
        );
      }
    },
    fill(one, other, css, opacity = 1, fade) {
      const rgba = paint(css, opacity);
      if (one.length !== other.length) {
        throw new TypeError(`fill: both lines need as many points, got ${one.length} and ${other.length} numbers`);
      }
      for (let i = 0; i + 1 < one.length; i += 2) {
        const apart = Math.abs(one[i]! - other[i]!);
        // Less is the float error of two ways to compute it, and what is not finite leaves a gap.
        if (apart > 0.01 && apart < Infinity) {
          throw new TypeError(`fill: both lines need the same x, got ${one[i]} and ${other[i]} at point ${i / 2}`);
        }
      }
      let slope = 0;
      let start = 1;
      if (fade) {
        const none = (top + fade.none) * dpr;
        const length = (top + fade.full) * dpr - none;
        // Without a place, as `y(0)` on a logarithm.
        if (!Number.isFinite(length)) {
          return;
        }
        if (Math.abs(length) >= 0.001) {
          slope = 1 / length;
          start = -none / length;
        }
      }
      clip();
      const x = (i: number) => (Number.isFinite(other[i]) ? one[i]! * dpr : NaN);
      const y = (points: ArrayLike<number>, i: number) => (top + points[i]!) * dpr;
      for (let i = 0; i + 3 < one.length; i += 2) {
        list.strip(x(i), y(one, i + 1), y(other, i + 1), x(i + 2), y(one, i + 3), y(other, i + 3), rgba, slope, start);
      }
    },
    axisLabel(value, text, css) {
      color(css);
      if (Number.isFinite(value)) {
        label(value, String(text), css);
      }
    },
    text(x, y, text, look) {
      for (const css of [look.color, look.background]) {
        if (css !== undefined) {
          color(css);
        }
      }
      if (Number.isFinite(x + y)) {
        write({ area, x, y, text: String(text), look: { ...look } });
      }
    },
  };
}
