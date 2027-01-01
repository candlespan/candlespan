import { cssColors } from '../render/css-color.ts';
import { cssColor, flatten, mix } from '../render/rgba.ts';
import type { Theme } from '../types.ts';

export type ReadColor = (css: string) => number; // as 0xAABBGGRR, throws for what cannot be painted

/** How bright an eye sees a color, 0 to 1. Without the straight part of sRGB, which only matters next to black. */
export function luminance(rgba: number): number {
  const channel = (shift: number) => ((((rgba >>> shift) & 255) / 255 + 0.055) / 1.055) ** 2.4;
  return 0.2126 * channel(0) + 0.7152 * channel(8) + 0.0722 * channel(16);
}

/** Of two opaque colors, 1 to 21, as in WCAG. */
export function contrast(a: number, b: number): number {
  const [low, high] = [luminance(a), luminance(b)].sort((x, y) => x - y);
  return (high! + 0.05) / (low! + 0.05);
}

/** As the chart paints them, opaque: a translucent background is on black. */
export function paintedColors(theme: Theme, read: ReadColor): { text: number; background: number } {
  const background = flatten(read(theme.background), 0xff000000);
  return { text: flatten(read(theme.text), background), background };
}

/** '#rrggbb' as it is painted on the background of this theme. */
export function paintedHex(css: string, theme: Theme, read: ReadColor = cssColors()): string {
  const rgba = flatten(read(css), paintedColors(theme, read).background);
  return `#${[0, 8, 16].map((shift) => ((rgba >>> shift) & 255).toString(16).padStart(2, '0')).join('')}`;
}

/**
 * A color that was made for the chart. Many a crosshair is faint on purpose, and there the focus could not be seen.
 * Such a one goes toward the color of the text, as far as it needs to for this contrast.
 */
export function clearColor(
  css: string,
  least: number,
  grounds: readonly number[],
  { text, background }: { text: number; background: number },
  read: ReadColor,
): string {
  const own = flatten(read(css), background);
  const isClear = (rgba: number) => grounds.every((ground) => contrast(rgba, ground) >= least);
  if (isClear(own)) {
    return css;
  }
  const mixed = [0.9, 0.8, 0.7, 0.6, 0.5, 0.4, 0.3, 0.2, 0.1].map((share) => mix(own, text, share));
  return cssColor(mixed.find(isClear) ?? text, 1);
}

/** Whether a color of prices is lost on the background, or looks like the other one. It counts all the same. */
export function isHardToSee(own: string, other: string, theme: Theme, read: ReadColor = cssColors()): boolean {
  const [a, b] = [read(own), read(other)];
  const apart = Math.hypot(...[0, 8, 16].map((shift) => ((a >>> shift) & 255) - ((b >>> shift) & 255)));
  return contrast(a, paintedColors(theme, read).background) < 1.6 || apart < 60;
}

export function canPaint(css: string): boolean {
  try {
    cssColors()(css);
    return true;
  } catch {
    return false;
  }
}

/** For what stands on the chart itself. `clear` throws for a color that cannot be painted. */
export function chartColors(
  theme: Theme,
  read: ReadColor = cssColors(),
): { clear(css: string, least: number): string; readonly muted: string } {
  const painted = paintedColors(theme, read);
  return {
    clear: (css, least) => clearColor(css, least, [painted.background], painted, read),
    muted: cssColor(mix(painted.text, painted.background, 0.74), 1),
  };
}

/** White or black, whichever can be read on this color. White as soon as that is clear enough. */
export function textOn(css: string): string {
  const [ground, white] = [cssColors()(css), 0xffffffff];
  return contrast(ground, white) >= 4.5 || contrast(ground, white) > contrast(ground, 0xff000000) ? '#fff' : '#000';
}
