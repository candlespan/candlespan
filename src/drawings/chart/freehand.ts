import type { Px } from '../tools/define.ts';
import type { DrawingPoint } from '../types.ts';
import { inPane, type Scene } from './dragged.ts';
import { pointBetween, standsAt, toTick } from './points.ts';

/** Closer than this to the last point a pen has not moved, in CSS pixels. */
const STEP = 2;
/** What a point that goes may change in the look, in CSS pixels. */
const LOOK = 0.5;
/** A pen that goes on for long is made simpler on its way, or each picture would take longer than the one before. */
const MANY = 1000;

/** Where a pen is: between bars, and without ticks. */
export function penAt(at: { readonly x: number; readonly y: number }, { frame, places, series }: Scene) {
  const { x, y } = inPane(at, frame);
  const bar = frame.index(x);
  const index = bar + (x - frame.x(bar)) / frame.barWidth;
  return pointBetween(index, toTick(frame.value(y), 0), places, series);
}

const placeOf = ({ price, ...point }: DrawingPoint, { frame, places, series }: Scene): Px => {
  const place = standsAt({ price, ...point }, places, series);
  return [place ? frame.x(place.index) : NaN, frame.y(price)];
};

/** How far a place is from the straight way between two others. */
function besideWay([x, y]: Px, [x0, y0]: Px, [x1, y1]: Px): number {
  const [dx, dy] = [x1 - x0, y1 - y0];
  const length = dx * dx + dy * dy;
  const share = length ? Math.max(0, Math.min(1, ((x - x0) * dx + (y - y0) * dy) / length)) : 0;
  return Math.hypot(x - x0 - share * dx, y - y0 - share * dy);
}

/** The numbers of the places that a line needs to stay within `reach` of all of them. */
function needed(places: readonly Px[], reach: number): readonly number[] {
  const kept = new Set([0, places.length - 1]);
  const open: (readonly [from: number, to: number])[] = [[0, places.length - 1]];
  for (let next = open.pop(); next; next = open.pop()) {
    const [from, to] = next;
    let [far, away] = [0, reach];
    for (let i = from + 1; i < to; i++) {
      const distance = besideWay(places[i]!, places[from]!, places[to]!);
      if (distance > away) {
        [far, away] = [i, distance];
      }
    }
    if (far) {
      kept.add(far);
      open.push([from, far], [far, to]);
    }
  }
  return [...kept].sort((a, b) => a - b);
}

/** The same line on the screen with fewer points, and at most `most`. */
export function simpler(points: readonly DrawingPoint[], most: number, scene: Scene): readonly DrawingPoint[] {
  const places = points.map((point) => placeOf(point, scene));
  let reach = LOOK;
  let kept = needed(places, reach);
  while (kept.length > most) {
    kept = needed(places, (reach *= 1.5));
  }
  return kept.map((i) => points[i]!);
}

/** `points` with the place where the pen is now. */
export function drawnOn(
  points: readonly DrawingPoint[],
  at: { readonly x: number; readonly y: number },
  scene: Scene,
): readonly DrawingPoint[] {
  const next = penAt(at, scene);
  const last = points.at(-1);
  if (!next) {
    return points;
  }
  if (last) {
    const [[x0, y0], [x1, y1]] = [placeOf(last, scene), placeOf(next, scene)];
    if (Math.hypot(x1 - x0, y1 - y0) < STEP) {
      return points;
    }
  }
  return [...(points.length < MANY ? points : simpler(points, MANY / 2, scene)), next];
}
