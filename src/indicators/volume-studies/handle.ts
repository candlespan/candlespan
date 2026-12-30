import type { Painter } from '../../module-types.ts';

/** What a trader takes hold of, as at a drawing. */
export function paintHandle(painter: Painter, x: number, y: number, color: string, background: string): void {
  painter.line([x, y, x, y], 10.5, color);
  painter.line([x, y, x, y], 7.5, background);
}
