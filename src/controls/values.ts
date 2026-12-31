import { cssColors } from '../render/css-color.ts';
import { cssColor, flatten, mix } from '../render/rgba.ts';
import type { Theme } from '../types.ts';
import { chartColors, clearColor, luminance, paintedColors, type ReadColor } from './contrast.ts';

type Given = keyof NonNullable<Theme['controls']>;

/** What the controls are painted with: the custom properties `--candlespan-popover` and so on, as CSS. */
export type ControlValues = Readonly<
  Record<
    | Exclude<Given, `${string}Foreground` | 'glass'>
    | 'text'
    | 'muted-foreground'
    | 'accent-foreground'
    | 'primary-foreground'
    | 'field'
    | 'halo'
    | 'destructive-halo'
    | Surface,
    string
  >
>;

/** What a popup is painted with, and what stands on it. */
type Surface =
  | 'surface'
  | 'surface-edge'
  | 'surface-filter'
  | 'surface-field'
  | 'surface-muted'
  | 'surface-destructive';

/** Reads a color of a theme. Throws a `TypeError` that names it. */
export function readThemeColor(read: ReadColor, name: string, css: string): number {
  try {
    return read(css);
  } catch (cause) {
    throw new TypeError(`Invalid theme color "${name}": ${String(css)}`, { cause });
  }
}

/** Where black and white stand out equally from a background. */
const MIDDLE = 0.179;

/** `background` is 0xAABBGGRR and opaque. */
export const schemeOf = (background: number): 'dark' | 'light' => (luminance(background) < MIDDLE ? 'dark' : 'light');

/** The same for a CSS color, as a chart with this background has it. */
export const schemeOfColor = (css: string): 'dark' | 'light' =>
  schemeOf(flatten(readThemeColor(cssColors(), 'background', css), 0));

/** `theme.controls` with the defaults, which follow from the other colors of the theme. Throws a `TypeError`. */
export function controlValues(theme: Theme, read: ReadColor = cssColors()): ControlValues {
  const { radius = 16, glass: _, ...given } = theme.controls ?? {};
  if (!Number.isFinite(radius) || radius < 0) {
    throw new TypeError(`Invalid theme value "controls.radius": ${String(radius)}`);
  }
  const painted = paintedColors(theme, read);
  const { background, text } = painted;
  const isDark = schemeOf(background) === 'dark';

  const check = (name: Given, css: string) => readThemeColor(read, `controls.${name}`, css);
  const color = (name: keyof typeof given, usual: string) => {
    const css = given[name];
    if (css === undefined) {
      return usual;
    }
    check(name, css);
    return css;
  };
  /** Around a control with a border of this color. */
  const halo = (css: string) => cssColor(flatten(read(css), background), 0.4);
  // Opaque, or the candles would be seen between the texts.
  const popover = flatten(
    read(color('popover', cssColor(isDark ? mix(text, background, 0.05) : background, 1))),
    background,
  );
  const accent = color('accent', cssColor(text, 0.1));
  const ring = color(
    'ring',
    clearColor(theme.crosshair, 3, [background, popover, flatten(read(accent), popover)], painted, read),
  );
  // It is only ever read on a popup.
  const destructive = color('destructive', clearColor(theme.down, 4.5, [popover], painted, read));
  const border = color('border', cssColor(text, 0.14));
  const field = cssColor(text, isDark ? 0.07 : 0.05);
  const muted = color('mutedForeground', chartColors(theme, read).muted);
  return {
    text: theme.text,
    popover: cssColor(popover, 1),
    border,
    input: color('input', cssColor(text, 0.22)),
    accent,
    'accent-foreground': color('accentForeground', theme.text),
    primary: color('primary', cssColor(text, 1)),
    'primary-foreground': color('primaryForeground', cssColor(background, 1)),
    field,
    'muted-foreground': muted,
    ring,
    halo: halo(ring),
    destructive,
    'destructive-halo': halo(destructive),
    radius: `${radius}px`,
    surface: cssColor(popover, 1),
    'surface-edge': border,
    'surface-filter': 'none',
    'surface-field': field,
    'surface-muted': muted,
    'surface-destructive': destructive,
  };
}

/** For what stands on a solid popup in a color that was made for the chart. `clear` throws for one that cannot be painted. */
export function popoverColors(
  theme: Theme,
  read: ReadColor = cssColors(),
): { clear(css: string, least: number): string } {
  const popover = read(controlValues(theme, read).popover);
  const painted = paintedColors(theme, read);
  return { clear: (css, least) => clearColor(css, least, [popover], painted, read) };
}

/** What is different for popups of glass, null for solid ones. Throws a `TypeError`. */
export function glassValues(
  theme: Theme,
  { popover: css }: ControlValues,
  read: ReadColor = cssColors(),
): Pick<ControlValues, Surface> | null {
  const glass = theme.controls?.glass;
  if (!glass) {
    return null;
  }
  const { opacity, blur } = glass;
  const check = (name: string, value: number, most: number) => {
    if (!(value >= 0 && value <= most)) {
      throw new TypeError(`Invalid theme value "controls.glass.${name}": ${String(value)}`);
    }
  };
  check('opacity', opacity, 1);
  check('blur', blur, 100);
  const popover = read(css);
  const isDark = schemeOf(popover) === 'dark';
  const text = cssColor(flatten(read(theme.text), popover), 1);
  // As thin as a hair, and a little brighter where the light comes from: top, right, bottom, left.
  const edge = (isDark ? [0.3, 0.12, 0.2, 0.3] : [1, 0.5, 0.8, 1])
    .map((share) => `rgba(255, 255, 255, ${share})`)
    .join(' ');
  return {
    surface: cssColor(popover, opacity),
    'surface-edge': edge,
    // White candles behind it would take the contrast of a light text.
    'surface-filter': `blur(${blur}px) saturate(2)${isDark ? ' brightness(0.65)' : ''}`,
    'surface-field': cssColor(isDark ? mix(read(theme.text), popover, 0.07) : popover, 1),
    // Nothing is faint on it: the ground is not the same everywhere.
    'surface-muted': text,
    'surface-destructive': text,
  };
}
