import type { Frame, PointerAt } from '../module-types.ts';

export type Segment = readonly [x0: number, y0: number, x1: number, y1: number];

export function distanceTo([x0, y0, x1, y1]: Segment, x: number, y: number): number {
  const [dx, dy] = [x1 - x0, y1 - y0];
  const share = ((x - x0) * dx + (y - y0) * dy) / (dx * dx + dy * dy || 1);
  const nearest = Math.min(Math.max(share, 0), 1);
  return Math.hypot(x - x0 - nearest * dx, y - y0 - nearest * dy);
}

/** How far a pointer is from a line with one point at each bar. `yAt` gives NaN for a gap. Infinity: nothing of it is near. */
export function nearLine(
  { x, index }: Pick<Frame, 'x' | 'index'>,
  at: Pick<PointerAt, 'x' | 'y' | 'reach'>,
  yAt: (bar: number) => number,
): number {
  const last = index(at.x + at.reach) + 1;
  let nearest = Infinity;
  for (let i = index(at.x - at.reach) - 1; i < last; i++) {
    const distance = distanceTo([x(i), yAt(i), x(i + 1), yAt(i + 1)], at.x, at.y);
    // Not Math.min, because of the gaps.
    if (distance < nearest) {
      nearest = distance;
    }
  }
  return nearest;
}
