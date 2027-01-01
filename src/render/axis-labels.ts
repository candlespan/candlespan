import type { Frame } from '../module-types.ts';

export const TAG_HEIGHT = 18;
/** From one line of a tag to the next. */
export const TAG_LINE = 14;
/** Of a tag with so many lines. */
export const tagHeight = (lines: number): number => TAG_HEIGHT + (lines - 1) * TAG_LINE;
/** Half of a digit, and a pixel more. */
export const HALF_DIGIT = 6;
/** Between the middles of two labels at least: closer together, the box of one hides half of the text of the other. */
export const LABEL_SPACING = TAG_HEIGHT / 2 + HALF_DIGIT;

/** What a module wrote on the axis of a pane. */
export interface AxisLabel {
  readonly pane: number; // index
  readonly value: number;
  readonly text: string;
  readonly color: string;
}

export interface PlacedAxisLabel {
  readonly label: AxisLabel;
  readonly y: number; // its middle, from the top of the pane
  readonly legible: boolean;
}

/** The middle of a tag that belongs to `y`. The whole tag stays inside of the pane. */
export const tagMiddle = (y: number, height: number, tag = TAG_HEIGHT): number =>
  Math.max(tag / 2, Math.min(height - tag / 2, y));

/**
 * Those of one pane, in the order in which they are drawn. `lastTag` is what the tag of the last price covers, and
 * `covered` what the legend covers, both from the top of the pane. Half of a number can be read as another one, so a
 * label under a later one or under that tag is not legible, and one that the legend would cut is left out. A pane that
 * is lower than a label has none, because the label of the next pane would cut it.
 */
export function placeAxisLabels(
  labels: readonly AxisLabel[],
  pane: Pick<Frame, 'y' | 'height'>,
  lastTag: { readonly top: number; readonly bottom: number } | null,
  covered = 0,
): readonly PlacedAxisLabel[] {
  if (pane.height < TAG_HEIGHT) {
    return [];
  }
  const placed = labels.flatMap((label) => {
    const wanted = pane.y(label.value);
    const y = tagMiddle(wanted, pane.height);
    // Without a range `wanted` is NaN.
    return wanted >= 0 && wanted <= pane.height && y - HALF_DIGIT >= covered ? [{ label, y }] : [];
  });
  return placed.map(({ label, y }, i) => {
    const underTag = lastTag !== null && y > lastTag.top - HALF_DIGIT && y < lastTag.bottom + HALF_DIGIT;
    return {
      label,
      y,
      legible: !underTag && !placed.slice(i + 1).some((later) => Math.abs(later.y - y) < LABEL_SPACING),
    };
  });
}
