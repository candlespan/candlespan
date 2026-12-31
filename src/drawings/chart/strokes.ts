import type { Painter } from '../../module-types.ts';
import type { FillShape, LineShape, Px, Shape } from '../tools/define.ts';
import { distanceTo, type Segment } from '../../scale/near-line.ts';
import { edgesOf, inside } from './geometry.ts';

/**
 * A line as it is on the screen. `skipped`: CSS pixels between the start of the line and the first one that is drawn,
 * negative on an extension beyond the start.
 */
export interface Stroke {
  readonly line: Segment;
  readonly skipped: number;
  readonly color: string;
  readonly width: number;
  readonly dashed: boolean;
}

/** One pixel around a fill. */
const outlineOf = ({ fill, color, outline = true }: FillShape): readonly LineShape[] =>
  !outline ? [] : fill.map((corner, i) => ({ line: [corner, fill[(i + 1) % fill.length]!], color }));

const linesOf = (shape: Shape): readonly LineShape[] =>
  'line' in shape ? [shape] : 'fill' in shape ? outlineOf(shape) : [];

/** Cut here, because dots on a line that goes on for a million pixels would be a million shapes. */
export function strokesOf(
  shapes: readonly Shape[],
  size: { readonly width: number; readonly height: number },
): readonly Stroke[] {
  return shapes.flatMap(linesOf).flatMap(({ line: [[x0, y0], [x1, y1]], extend, color, width = 1, dashed = false }) => {
    // Dashes of a negative one would never reach the end of the line.
    if (!(width > 0 && width < Infinity)) {
      throw new RangeError(`the width of a line has to be a number above 0, got ${width}`);
    }
    const [dx, dy] = [x1 - x0, y1 - y0];
    // An end without a place, as a price of 0 on a logarithm.
    if (!Number.isFinite(Math.hypot(dx, dy))) {
      return [];
    }
    // The side is one of the screen. The points can have been set from right to left.
    const goesOn = (side: 'left' | 'right') => dx !== 0 && (extend === 'both' || extend === side);
    const [before, after] = dx > 0 ? [goesOn('left'), goesOn('right')] : [goesOn('right'), goesOn('left')];
    // Larger than the pane, so that no round end can be seen.
    const box = { left: -width, top: -width, right: size.width + width, bottom: size.height + width };
    const part = inside([x0, y0, x1, y1], box, before ? -Infinity : 0, after ? Infinity : 1);
    if (!part) {
      return [];
    }
    const [from, to] = part;
    return {
      line: [x0 + from * dx, y0 + from * dy, x0 + to * dx, y0 + to * dy],
      skipped: from * Math.hypot(dx, dy),
      color,
      width,
      dashed,
    };
  });
}

export function paintStroke(
  painter: Painter,
  { line, skipped, width, dashed }: Stroke,
  color: string,
  dotted: boolean,
): void {
  if (!dotted && !dashed) {
    return painter.line(line, width, color);
  }
  const [x0, y0, x1, y1] = line;
  const length = Math.hypot(x1 - x0, y1 - y0);
  // A dot is a line without a length and with round ends.
  const [on, apart] = dotted ? [0, 3 * Math.max(1, width)] : [4 + 2 * width, 8 + 5 * width];
  const points: number[] = [];
  // Counted from the first point and not from the edge of the picture, so that they stand still while the chart moves.
  const placeAt = (at: number) => {
    const share = Math.max(0, Math.min(length, at)) / (length || 1);
    return [x0 + share * (x1 - x0), y0 + share * (y1 - y0)];
  };
  // Without the whole dashes before it: beside a large number a step of the loop would be lost.
  const phase = skipped % apart;
  for (let at = Math.ceil((phase - on) / apart) * apart - phase; at <= length; at += apart) {
    points.push(...placeAt(at), ...placeAt(at + on), NaN, NaN);
  }
  painter.line(points, width, color);
}

export function paintFill(painter: Painter, { fill, opacity = 0.15 }: FillShape, color: string): void {
  const [upper, lower] = edgesOf(fill);
  painter.fill(upper, lower, color, opacity);
}

/** `finger`: 24 px wide in place of 9. */
export function paintHandles(
  painter: Painter,
  points: readonly Px[],
  colors: { readonly line: string; readonly background: string },
  finger: boolean,
): void {
  const width = finger ? 24 : 9;
  for (const [x, y] of points) {
    // The border is 1.5 px wide.
    painter.line([x, y, x, y], width + 1.5, colors.line);
    painter.line([x, y, x, y], width - 1.5, colors.background);
  }
}

/** What is under a pointer: a handle goes before the line. Null: farther than `reach`. */
export function grabbed(
  strokes: readonly Stroke[],
  handles: readonly Px[],
  { x, y, reach }: { readonly x: number; readonly y: number; readonly reach: number },
): { readonly distance: number; readonly handle: number | null } | null {
  let found: { distance: number; handle: number | null } | null = null;
  handles.forEach(([left, top], handle) => {
    const distance = Math.hypot(x - left, y - top);
    // Of two at the same place the last one lies on top.
    if (distance <= (found?.distance ?? reach)) {
      found = { distance, handle };
    }
  });
  if (found) {
    return found;
  }
  const distance = Math.min(...strokes.map(({ line }) => distanceTo(line, x, y)));
  return distance <= reach ? { distance, handle: null } : null;
}
