import { clampView, limitBarWidth, xOfIndex, type BarWidthLimits, type View } from '../scale/view.ts';

/** So much of the width takes a span that the bars have to get narrower for. */
const FILLED = 0.8;

/**
 * The view in which the places `from` to `to` are in the plot, as whole bars. The same object if they are already, null if
 * they do not fit. They stand in the middle then, and the bars get narrower only if they have to.
 */
export function showing(
  view: View,
  width: number,
  length: number,
  { from, to }: { from: number; to: number },
  { minBarWidth }: BarWidthLimits,
): View | null {
  const half = view.barWidth / 2;
  if (xOfIndex(view, width, length, from) - half > -0.01 && xOfIndex(view, width, length, to) + half < width + 0.01) {
    return view;
  }
  const count = to - from + 1;
  const barWidth = Math.min(view.barWidth, Math.max(minBarWidth, (width * FILLED) / count));
  if (count * barWidth > width) {
    return null;
  }
  return clampView({ barWidth, rightOffset: width / barWidth / 2 - (length - 0.5 - (from + to) / 2) }, width, length);
}

/**
 * The view that these places take from edge to edge, with `free` empty ones after them. What is too few for the limits stands in the
 * middle, and of what is too much the end is there: then `isWhole` is false.
 */
export function filling(
  width: number,
  length: number,
  { from, to, free }: { from: number; to: number; free: number },
  limits: BarWidthLimits,
) {
  const count = to - from + 1 + free;
  const barWidth = limitBarWidth(width / count, limits);
  const left = width / barWidth - count;
  const view = clampView({ barWidth, rightOffset: to - (length - 1) + free + Math.max(0, left / 2) }, width, length);
  return { view, isWhole: left > -0.01 };
}
