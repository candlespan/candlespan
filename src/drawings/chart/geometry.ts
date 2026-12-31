import type { Segment } from '../../scale/near-line.ts';

export interface Box {
  readonly left: number;
  readonly top: number;
  readonly right: number;
  readonly bottom: number;
}

/**
 * The part of a line that is in a box, as shares of the way from its start (0) to its end (1). `from` and `to` limit it:
 * -Infinity and Infinity go on beyond the ends. Null: none.
 */
export function inside(
  [x0, y0, x1, y1]: Segment,
  box: Box,
  from: number,
  to: number,
): readonly [from: number, to: number] | null {
  const sides = [
    [x0, x1 - x0, box.left, box.right],
    [y0, y1 - y0, box.top, box.bottom],
  ] as const;
  for (const [start, way, low, high] of sides) {
    if (way === 0) {
      if (start < low || start > high) {
        return null;
      }
      continue;
    }
    const one = (low - start) / way;
    const other = (high - start) / way;
    from = Math.max(from, Math.min(one, other));
    to = Math.min(to, Math.max(one, other));
  }
  return from <= to ? [from, to] : null;
}

type Corners = readonly (readonly [x: number, y: number])[];

/** The heights where a vertical line at `x` crosses the outline of a shape that bulges nowhere inwards. */
function heightsAt(corners: Corners, x: number): readonly number[] {
  return corners.flatMap(([x0, y0], i) => {
    const [x1, y1] = corners[(i + 1) % corners.length]!;
    if (x < Math.min(x0, x1) || x > Math.max(x0, x1)) {
      return [];
    }
    return x0 === x1 ? [y0, y1] : [y0 + ((x - x0) / (x1 - x0)) * (y1 - y0)];
  });
}

/** Its upper and its lower edge as x0, y0, x1, y1, ... from left to right. */
export function edgesOf(corners: Corners): readonly [upper: number[], lower: number[]] {
  const places = [...new Set(corners.map(([x]) => x))].sort((a, b) => a - b);
  const numbers = new Map(places.map((x, i) => [x, i]));
  const upper = places.flatMap((x) => [x, Infinity]);
  const lower = places.flatMap((x) => [x, -Infinity]);
  // Each side only at the places that it passes: an ellipse has up to 256 of them.
  corners.forEach(([x0, y0], i) => {
    const [x1, y1] = corners[(i + 1) % corners.length]!;
    const [one, other] = [numbers.get(x0)!, numbers.get(x1)!];
    for (let place = Math.min(one, other); place <= Math.max(one, other); place++) {
      const share = x0 === x1 ? 0 : (places[place]! - x0) / (x1 - x0);
      // The end of one that is upright is the start of the next side.
      const y = y0 + share * (y1 - y0);
      upper[2 * place + 1] = Math.min(upper[2 * place + 1]!, y);
      lower[2 * place + 1] = Math.max(lower[2 * place + 1]!, y);
    }
  });
  return [upper, lower];
}

export function isInside(corners: Corners, x: number, y: number): boolean {
  const heights = heightsAt(corners, x);
  return y >= Math.min(...heights) && y <= Math.max(...heights);
}
