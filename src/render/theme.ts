import { controlValues, glassValues, readThemeColor, schemeOf, type ControlValues } from '../controls/values.ts';
import type { Theme } from '../types.ts';
import { cssColors } from './css-color.ts';
import { flatten } from './rgba.ts';

/** What a theme is painted with. The numbers are 0xAABBGGRR, ready for the draw list. */
export interface Palette {
  theme: Theme;
  background: number;
  grid: number;
  up: number;
  down: number;
  text: number; // of the last price, opaque: a number of an axis can be under its tag
  scheme: 'dark' | 'light'; // for what the browser draws itself, as selected text and scrollbars
  controls: ControlValues;
  glass: ReturnType<typeof glassValues>; // in place of some of them, where the browser and the person want it
}

/** Marks the last price while the chart is stale, in both forms the two layers need. */
export const STALE_CSS = '#5f6470';
export const STALE_RGBA = 0xff70645f;
export const STALE_TEXT_CSS = '#ffffff';

const colorFields = ['background', 'grid', 'text', 'up', 'down', 'crosshair'] as const;

/** A canvas silently keeps its old font for what it cannot read, such as var(--font). A new one has 10px. */
function isFont(family: unknown): boolean {
  if (typeof family !== 'string') {
    return false;
  }
  const context = document.createElement('canvas').getContext('2d')!;
  const old = context.font;
  context.font = `12px ${family}`;
  return context.font !== old;
}

/** Throws a `TypeError` for a theme that cannot be painted. */
export function resolveTheme(theme: Theme): Palette {
  if (!isFont(theme.fontFamily)) {
    throw new TypeError(`Invalid theme fontFamily: ${String(theme.fontFamily)}`);
  }
  const color = cssColors();
  const read = (field: (typeof colorFields)[number]) => readThemeColor(color, field, theme[field]);
  for (const field of colorFields) {
    read(field);
  }

  // Grid, candles and tags stay opaque, so a translucent color is mixed with what is under it.
  const background = flatten(read('background'), 0);
  const controls = controlValues(theme, color);
  return {
    theme,
    background,
    grid: flatten(read('grid'), background),
    up: flatten(read('up'), background),
    down: flatten(read('down'), background),
    text: flatten(read('text'), background),
    scheme: schemeOf(background),
    controls,
    glass: glassValues(theme, controls, color),
  };
}
