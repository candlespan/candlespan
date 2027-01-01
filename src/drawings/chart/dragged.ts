import type { Frame } from '../../module-types.ts';
import type { Places } from '../../time/places.ts';
import type { Handle } from '../tools/define.ts';
import type { DrawingPoint } from '../types.ts';
import { heldPrice, type Aim } from './magnet.ts';
import { pointAt, shifted, toTick, type Series } from './points.ts';

/** What a picture was made of. */
export interface Scene {
  readonly frame: Frame;
  readonly places: Places;
  readonly series: Series;
}

interface Pointer {
  readonly x: number;
  readonly y: number;
}

/** Where a drawing was grabbed: from the pointer to the point that it holds, in CSS pixels. `handle`: null for all of it. */
export interface Grip {
  readonly handle: Handle | null;
  readonly dx: number;
  readonly dy: number;
  /** The point whose time it moves by: the first one that has a place. */
  readonly by: number;
  /** Its times say nothing, so it only goes up and down. */
  readonly level: boolean;
  /** Its prices say nothing, so it only goes to other bars. They can be some that this scale has no place for. */
  readonly free: boolean;
}

/** A pointer goes on outside of the pane, and a point must not. */
export const inPane = ({ x, y }: Pointer, { width, height }: Frame): Pointer => ({
  x: Math.max(0, Math.min(width - 1, x)),
  y: Math.max(0, Math.min(height, y)),
});

/** Null: the point has no place now. */
export function gripAt(
  points: readonly DrawingPoint[],
  handle: Handle | null,
  at: Pointer,
  { frame, places }: Scene,
  level = false,
  free = false,
): Grip | null {
  const found = points.map(({ time, interval }) => places.indexOf(time, interval));
  const by = level ? 0 : (handle?.[0] ?? Math.max(0, found.findIndex(Boolean)));
  const place = found[by];
  // All of a box that goes on can be moved up and down, also while no corner of it is loaded.
  if (!place && !level && handle !== null) {
    return null;
  }
  const grip = {
    handle,
    by,
    level,
    free,
    dx: place && !level ? frame.x(place.index) - at.x : 0,
    dy: free ? 0 : frame.y(points[handle?.[1] ?? by]!.price) - at.y,
  };
  return Number.isFinite(grip.dy) ? grip : null;
}

/**
 * The points with the pointer at this place. Always from those before the drag, and never from the last move: older bars can have come
 * between the two, so nothing here remembers the number of a bar. Null: a point has no place now, or would have none there.
 */
export function dragged(
  points: readonly DrawingPoint[],
  { handle, dx, dy, by, level: isLevel, free }: Grip,
  at: Aim,
  { frame, places, series }: Scene,
): readonly DrawingPoint[] | null {
  const held = points[by]!;
  const priceAt = (height: number) => toTick(frame.value(height), series.tickSize);
  if (isLevel) {
    const price = priceAt(inPane({ x: at.x, y: at.y + dy }, frame).y);
    return Number.isFinite(price) ? points.map((point) => ({ ...point, price })) : null;
  }
  const here = places.indexOf(held.time, held.interval);
  if (!here && handle !== null) {
    return null;
  }
  // Of a whole line only the pointer is kept in the pane: its first point can lie outside.
  const pointer = inPane(at, frame);
  const { x, y } =
    handle === null ? { x: pointer.x + dx, y: pointer.y + dy } : inPane({ x: at.x + dx, y: at.y + dy }, frame);
  const wanted = here ? frame.index(x) - here.index : 0;
  // A start that is not loaded cannot go along: a box that has one only goes up and down.
  const bars = handle !== null || points.every(({ time, interval }) => places.indexOf(time, interval)) ? wanted : 0;
  if (handle !== null) {
    const [timeOf, priceOf] = handle;
    const level = at.shift && timeOf === priceOf ? (points[priceOf - 1] ?? points[priceOf + 1]) : undefined;
    const price = free
      ? points[priceOf]!.price
      : level
        ? level.price
        : (heldPrice(frame.index(x), { y, magnet: at.magnet }, frame) ?? priceAt(y));
    // At its own bar it keeps its time, which can be one within that bar.
    const next = bars ? pointAt(here!.index + bars, price, places, series) : { ...held, price };
    if (!next) {
      return null;
    }
    const { time, interval } = next;
    return points.map((point, i) => {
      const { part, ...rest } = point;
      return {
        // At another bar it is not on the way to the next one any more.
        ...(i === timeOf && bars ? rest : point),
        ...(i === timeOf && { time, interval }),
        ...(i === priceOf && { price }),
      };
    });
  }
  const move = free ? 0 : y - frame.y(held.price);
  // By the same height on the screen: on a logarithm the line stays under the hand and keeps its look.
  const next = points.map((point) =>
    shifted(point, bars, Math.abs(move) < 0.5 ? point.price : priceAt(frame.y(point.price) + move), places, series),
  );
  return next.every((point) => point && Number.isFinite(point.price)) ? (next as DrawingPoint[]) : null;
}
