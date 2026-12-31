import type { Bar } from '../types.ts';

/** All lengths are CSS pixels. `width` and `height` are the plot area without the axes. */
export interface View {
  barWidth: number;
  rightOffset: number; // bars between the last bar and the right edge, negative when scrolled back
}

export interface BarWidthLimits {
  readonly minBarWidth: number;
  readonly maxBarWidth: number;
}

/** x of the bar center. */
export function xOfIndex(view: View, width: number, length: number, index: number): number {
  return width - (view.rightOffset + length - 1 - index + 0.5) * view.barWidth;
}

export function indexAtX(view: View, width: number, length: number, x: number): number {
  return length - 1 + view.rightOffset + 0.5 - (width - x) / view.barWidth;
}

/** First and last bar that are at least partly inside the plot. With another `last`, also places right of the last bar. */
export function visibleRange(
  view: View,
  width: number,
  length: number,
  last = length - 1,
): { from: number; to: number } | null {
  const from = Math.max(0, Math.floor(indexAtX(view, width, length, 0) - 0.5) + 1);
  const to = Math.min(last, Math.ceil(indexAtX(view, width, length, width) + 0.5) - 1);
  return from <= to ? { from, to } : null;
}

export function pan(view: View, dx: number): View {
  return { ...view, rightOffset: view.rightOffset - dx / view.barWidth };
}

export function limitBarWidth(barWidth: number, { minBarWidth, maxBarWidth }: BarWidthLimits): number {
  return Math.min(maxBarWidth, Math.max(minBarWidth, barWidth));
}

export function zoomAt(view: View, width: number, x: number, factor: number, limits: BarWidthLimits): View {
  const barWidth = limitBarWidth(view.barWidth * factor, limits);
  const rightOffset = view.rightOffset + (width - x) / barWidth - (width - x) / view.barWidth;
  return { barWidth, rightOffset };
}

export function afterAppend(view: View, appended: number): View {
  // Above -0.5 the center of the last bar was visible, so the view follows it.
  return view.rightOffset > -0.5 ? view : { ...view, rightOffset: view.rightOffset - appended };
}

/**
 * The view for bars that replace others: the bar at the right edge stays there, or the one before it if it is gone.
 * A view that follows the last bar goes on doing so. When `after` does not cover the time at the edge, it starts to,
 * with `rightBars` empty ones after the last.
 */
export function keepPlace(view: View, before: readonly Bar[], after: readonly Bar[], rightBars: number): View {
  if (view.rightOffset >= -0.5) {
    return view;
  }
  const edge = Math.max(0, Math.ceil(before.length + view.rightOffset) - 1);
  const time = before[edge]?.time;
  const [first, last] = [after[0], after.at(-1)];
  if (time === undefined || !first || time < first.time || time > last!.time) {
    return { ...view, rightOffset: rightBars };
  }
  const newer = after.filter((bar) => bar.time > time).length;
  return { ...view, rightOffset: view.rightOffset + (before.length - 1 - edge) - newer };
}

export function clampView(view: View, width: number, length: number): View {
  if (length === 0) {
    return view;
  }
  // Never below 0: an unsized (hidden) plot must not scroll the view away from the last bar.
  const max = Math.max(0, width / view.barWidth - 1);
  return { ...view, rightOffset: Math.min(max, Math.max(1 - length, view.rightOffset)) };
}

export function nearestIndex(view: View, width: number, length: number, x: number, last = length - 1): number {
  return Math.min(last, Math.max(0, Math.round(indexAtX(view, width, length, x))));
}

/** The bar at a point of a plot, null for a point outside of it, or one whose x is no number. A y that is none has no say. */
export function barAt(
  view: View,
  { width, height }: { width: number; height: number },
  length: number,
  { x, y }: { x: number; y: number },
  last?: number,
): number | null {
  if (!length || !(x >= 0 && x < width) || y < 0 || y >= height) {
    return null;
  }
  return nearestIndex(view, width, length, x, last);
}
