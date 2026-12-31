import type { DrawingPoint } from '../types.ts';
import { inPane, type Scene } from './dragged.ts';
import { heldPrice, type Aim } from './magnet.ts';
import { pointAt, toTick } from './points.ts';

/** Closer than this on the screen is the second click of a double click, and no line. */
const SAME_PLACE = 5;

/** A drawing that is not finished. Its points are times, so older bars, a move of the chart or another interval change nothing in it. */
export interface Draft {
  readonly set: readonly DrawingPoint[];
  /**
   * Where the pointer is, null outside. Its bar and price are read while drawing: the wheel and a new bar move the chart below a mouse
   * that stands still. A point is one that the keys or a finger have aimed at.
   */
  readonly next: Aim | DrawingPoint | null;
}

export const EMPTY: Draft = { set: [], next: null };

const isPoint = (at: Aim | DrawingPoint): at is DrawingPoint => 'time' in at;

/** Where a pointer puts a point. `level`: the price that Shift keeps. `held`: by the magnet. */
function placeOf(at: Aim, level: DrawingPoint | undefined, { frame, places, series }: Scene) {
  const { x, y } = inPane(at, frame);
  const index = frame.index(x);
  const isLevel = at.shift && level;
  const held = isLevel ? null : heldPrice(index, { y, magnet: at.magnet }, frame);
  const price = isLevel ? level.price : (held ?? toTick(frame.value(y), series.tickSize));
  return { point: pointAt(index, price, places, series), held: held !== null };
}

export const pointOf = (at: Aim | DrawingPoint, level: DrawingPoint | undefined, scene: Scene): DrawingPoint | null =>
  isPoint(at) ? at : placeOf(at, level, scene).point;

/** The points of the picture: those that are set, and the one below the pointer. `handles`: how many of them are marked, the last one while the magnet holds it. */
export function pointsOf(
  { set, next }: Draft,
  scene: Scene,
): { readonly points: readonly DrawingPoint[]; readonly handles: number } {
  const { point, held } = !next
    ? { point: null, held: false }
    : isPoint(next)
      ? { point: next, held: true }
      : placeOf(next, set.at(-1), scene);
  const points = point ? [...set, point] : set;
  return { points, handles: held ? points.length : set.length };
}

export function isSamePlace(
  one: DrawingPoint,
  other: DrawingPoint,
  { frame, places }: Scene,
  within = SAME_PLACE,
): boolean {
  const [a, b] = [one, other].map(({ time, interval, price }) => {
    const place = places.indexOf(time, interval);
    return place && { x: frame.x(place.index), y: frame.y(price) };
  });
  return Boolean(a && b && Math.hypot(a.x - b.x, a.y - b.y) < within);
}
