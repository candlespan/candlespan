import { chartColors } from '../controls/contrast.ts';
import type { Painter } from '../module-types.ts';
import type { Theme } from '../types.ts';
import { HEIGHT, type Label, type Placed } from './labels.ts';

/** From one dot to the next, and its length. */
const [STEP, DOT] = [6, 2];
const [PADDING, BELL, GAP] = [8, 14, 5];
export const SIZE = 12;

export interface AlertColors {
  readonly mark: string;
  readonly text: string;
  readonly background: string;
}

/** `read`: of a color, for tests without a canvas. */
export function alertColors(theme: Theme, color: string | undefined, read?: (css: string) => number): AlertColors {
  const { clear } = chartColors(theme, read);
  return {
    mark: clear(color ?? theme.controls?.ring ?? '#5949cb', 3),
    text: clear(theme.text, 4.5),
    background: clear(theme.background, 0),
  };
}

/** All lines first, and then all labels: a layer that takes turns makes the chart slow. */
export function paintLine(painter: Painter, { y }: Pick<Placed, 'y'>, width: number, { mark }: AlertColors): void {
  const top = Math.round(y) - 0.75;
  for (let x = 0; x < width; x += STEP) {
    painter.rect(x, top, DOT, 1.5, mark);
  }
}

/** Drawn in a square of 24, around its middle. */
const BODY = [
  -6.5, 5.5, -5, 3.5, -5, -1, -4.4, -3.6, -2.6, -5.6, 0, -6.4, 2.6, -5.6, 4.4, -3.6, 5, -1, 5, 3.5, 6.5, 5.5, -6.5, 5.5,
];
const CLAPPER = [-1.8, 8, 0, 8.8, 1.8, 8];

function bell(painter: Painter, x: number, y: number, color: string): void {
  const scale = BELL / 18;
  for (const shape of [BODY, CLAPPER]) {
    painter.line(
      shape.map((at, i) => (i % 2 ? y - 0.5 + at * scale : x + at * scale)),
      1.4,
      color,
    );
  }
}

export interface Painted {
  readonly label: Label;
  /** Half of what is painted. */
  readonly halfWidth: number;
}

/** `words`: what stands behind the bell, and how wide that is. Solid, because a price is written in it. */
export function paintLabel(
  painter: Painter,
  label: Label,
  words: { readonly text: string; readonly width: number },
  { mark, text, background }: AlertColors,
  isHeld: boolean,
): Painted {
  const { x, y } = label;
  const halfWidth = (2 * PADDING + BELL + GAP + words.width) / 2;
  // Its ends are round: a line without a length is a dot.
  const body = [x - halfWidth + HEIGHT / 2, y, x + halfWidth - HEIGHT / 2, y];
  painter.line(body, HEIGHT, mark);
  painter.line(body, HEIGHT - (isHeld ? 4 : 2), background);
  bell(painter, x - halfWidth + PADDING + BELL / 2, y, mark);
  painter.text(x - halfWidth + PADDING + BELL + GAP, y, words.text, { color: text, size: SIZE });
  return { label, halfWidth };
}
