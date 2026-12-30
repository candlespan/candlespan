import { chartColors, paintedColors, type ReadColor } from './contrast.ts';
import { cssColors } from '../render/css-color.ts';
import { cssColor, flatten, mix } from '../render/rgba.ts';
import type { Theme } from '../types.ts';

/** What late numbers and notes are painted with on the chart. */
export function lateColors(
  theme: Theme,
  read: ReadColor = cssColors(),
): {
  /** Paler, as far as a contrast of 4.5 allows. A color that cannot be painted stays as it is. */
  late(css: string): string;
  readonly quiet: string;
  readonly error: string;
} {
  const { background } = paintedColors(theme, read);
  const { clear, muted } = chartColors(theme, read);
  return {
    late(css) {
      try {
        return clear(cssColor(mix(flatten(read(css), background), background, 0.65), 1), 4.5);
      } catch {
        return css;
      }
    },
    quiet: muted,
    error: clear(theme.controls?.destructive ?? theme.down, 4.5),
  };
}
