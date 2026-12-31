import { chartColors } from '../controls/contrast.ts';
import type { Painter, TextLook } from '../module-types.ts';
import type { Theme } from '../types.ts';
import type { Sign } from './groups.ts';
import type { Looks } from './looks.ts';

/** CSS pixels of a triangle, and of a badge in the row. */
const [WIDE, HIGH, BADGE] = [6.5, 11, 20];
const DIGIT = 7;

export interface SignColors {
  readonly up: string;
  readonly down: string;
  readonly other: string;
  readonly text: string;
  readonly background: string;
  /** Of the page, as clear as ours. */
  clear(css: string): string;
}

/** `read`: of a color, for tests without a canvas. */
export function signColors(theme: Theme, read?: (css: string) => number): SignColors {
  const { clear, muted } = chartColors(theme, read);
  const sign = (css: string) => clear(css, 3);
  return {
    up: sign(theme.up),
    down: sign(theme.down),
    other: sign(muted),
    text: clear(theme.text, 4.5),
    background: clear(theme.background, 0),
    clear: sign,
  };
}

/** The tip is where `at` says, and points up for a buy. */
function triangle(
  painter: Painter,
  x: number,
  tip: number,
  side: 'buy' | 'sell',
  colors: SignColors,
  color: string,
  size = 1,
): void {
  const base = tip + (side === 'buy' ? 1 : -1) * HIGH * size;
  const [left, right] = [x - WIDE * size, x + WIDE * size];
  const outline = [left, base, x, tip, right, base, left, base];
  // A candle can have the same color, and a hollow one the same look as an empty triangle.
  painter.line(outline, 6, colors.background);
  painter.fill([left, base, x, tip, right, base], [left, base, x, base, right, base], color);
  // The edge of an area is not smooth.
  painter.line(outline, 1.5, color);
}

export const countText = (total: number) => (total >= 100 ? '99+' : String(total));

export interface Drawn {
  readonly sign: Sign;
  /** Half of what is painted, for a mouse. */
  readonly halfWidth: number;
  readonly halfHeight: number;
}

export function paintSign(painter: Painter, sign: Sign, looks: Looks, colors: SignColors): Drawn {
  const { x, y, barX, counts, first, isAtPrice } = sign;
  const { total, buys, sells, kinds } = counts;
  const own = total === 1 ? looks.color(first.event) : undefined;
  const sideColor = buys ? colors.up : colors.down;
  const count = total > 1 ? countText(total) : '';
  const write = (at: number, words: string, more: Partial<TextLook> = {}) =>
    painter.text(at, y, words, { color: colors.text, size: 11, ...more });
  if (isAtPrice) {
    const side = buys ? 'buy' : 'sell';
    triangle(painter, barX, side === 'buy' ? y - 7 : y + 7, side, colors, own ? colors.clear(own) : sideColor);
    if (count) {
      write(barX + WIDE + 4, count, { background: colors.background });
    }
    return { sign, halfWidth: WIDE + (count ? 2 + count.length * DIGIT : 0), halfHeight: HIGH / 2 + 1 };
  }
  const isGap = total === 1 && typeof first.place === 'object' && first.place?.by === 'gap';
  const isTrade = kinds[0] === 'trade';
  const isMixed = kinds.length > 1;
  const color = own ? colors.clear(own) : isTrade && !isMixed && !(buys && sells) ? sideColor : colors.other;
  // Two of these can stand 44 px beside each other.
  const isTight = count.length > 2;
  const symbol = isTrade && !isMixed && buys && sells && !isTight ? 18 : 12;
  const inner = symbol + (count ? 3 + count.length * (isTight ? 6 : DIGIT) : 0) + (isGap ? 9 : 0);
  const half = Math.max(0, inner - BADGE + 8) / 2;
  // Where the bar is, if the sign had to stay inside of the plot.
  if (Math.abs(barX - x) > 1) {
    painter.line([x + Math.sign(barX - x) * (half + BADGE / 2), y, barX, y], 1.5, color);
  }
  // Its ends are round: a line without a length is a dot.
  const body = [x - half, y, x + half, y];
  painter.line(body, BADGE + 3, colors.background);
  painter.line(body, BADGE, color);
  painter.line(body, BADGE - 3, colors.background);
  // Hollow: it is from before this bar.
  if (!isGap) {
    painter.line(body, BADGE - 3, color, 0.16);
  }
  const left = x - inner / 2;
  const middle = left + symbol / 2;
  if (isMixed) {
    for (const [dx, dy] of [
      [1.5, -1.5],
      [-1.5, 1.5],
    ] as const) {
      const [l, t, r, b] = [middle + dx - 3, y + dy - 3, middle + dx + 3, y + dy + 3];
      painter.rect(l, t, 6, 6, colors.background);
      painter.line([l, t, r, t, r, b, l, b, l, t], 1.2, colors.text);
    }
  } else if (isTrade) {
    const [aside, size] = buys && sells ? (isTight ? [3.5, 0.5] : [5, 0.7]) : [0, 0.7];
    if (buys) {
      triangle(painter, middle - aside, y - size * 5.7, 'buy', colors, own ? color : colors.up, size);
    }
    if (sells) {
      triangle(painter, middle + aside, y + size * 5.7, 'sell', colors, own ? color : colors.down, size);
    }
  } else {
    write(middle, looks.mark(kinds[0]!), { align: 'center' });
  }
  if (count) {
    write(left + symbol + 3, count, { size: isTight ? 10 : 11 });
  }
  if (isGap) {
    const to = x + inner / 2;
    painter.line([to - 7, y, to, y, NaN, NaN, to - 3, y - 3, to, y, to - 3, y + 3], 1.2, colors.text);
  }
  return { sign, halfWidth: half + BADGE / 2, halfHeight: BADGE / 2 };
}
