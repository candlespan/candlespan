import type { Hit, HitList, Layer, PointerAt } from '../module-types.ts';
import type { PriceAxis } from '../scale/price-axis.ts';
import type { Drawn } from './pane-frame.ts';

export type Keys = Pick<PointerAt, 'shift' | 'ctrl' | 'alt'>;

/** CSS pixels from the top left of the chart. */
export interface Point {
  readonly x: number;
  readonly y: number;
  readonly keys?: Keys; // without them none is pressed
}

export interface Found {
  readonly layer: Layer;
  readonly hit: Hit;
  readonly at: PointerAt; // what its layer was asked with
  readonly axis: PriceAxis; // of its pane
}

/** Where a pointer is in a pane, and whether that is its upper or lower end, or beyond it. */
type PointInPane = PointerAt & { readonly edge: boolean };

/**
 * How far around a pointer something is under it. For a finger half of 44 px, the smallest target. `tap`: what a finger can
 * only press, or half of the chart would be a button between a few lines.
 */
const REACH = { mouse: 6, touch: 22, tap: 12 };

const NO_KEYS: Keys = { shift: false, ctrl: false, alt: false };

/** Null in a pane that is not there, or has no scale that works. Frozen: the layers of a pane share one. */
export function pointInPane(
  { layout, frames }: Drawn,
  pane: number,
  { x, y, keys = NO_KEYS }: Point,
  touch: boolean,
): PointInPane | null {
  const frame = frames[pane];
  if (!frame || !layout.panes[pane]!.axis) {
    return null;
  }
  const { width, height } = frame;
  const own = y - layout.panes[pane]!.top;
  // A price or a bar that nobody can see must not come out of a drag.
  const value = frame.value(Math.min(height, Math.max(0, own)));
  if (Number.isNaN(value)) {
    return null;
  }
  return Object.freeze({
    x,
    y: own,
    value,
    reach: touch ? REACH.touch : REACH.mouse,
    touch,
    index: frame.index(Math.max(0, Math.min(width - 1, x))),
    ...keys,
    // A mouse at the end of the screen gets no farther than its last pixel.
    edge: own < 1 || own >= height - 1,
  });
}

/** For the pointer it is not there: it has nothing but a menu. */
const hasOnlyMenu = ({ hit }: Found) =>
  Boolean((hit.menu || hit.items) && !hit.press && !hit.drag && hit.cursor === undefined);

const byDistance = (a: Found, b: Found) => a.hit.distance - b.hit.distance;

/**
 * All that count at a point of the picture, the front one first, each layer in its own order. This runs code of modules,
 * which may change the chart in any way.
 */
export function hitsAt(drawn: Drawn | null, point: Point, touch: boolean): readonly Found[] {
  if (!drawn || point.x < 0 || point.x >= drawn.layout.width) {
    return [];
  }
  const { layout, layers, frames } = drawn;
  const pane = layout.panes.findIndex(({ top, height }) => point.y >= top && point.y < top + height);
  const at = pointInPane(drawn, pane, point, touch);
  if (!at) {
    return [];
  }
  const axis = layout.panes[pane]!.axis!;
  const found = [...layers[pane]!].reverse().flatMap((layer) =>
    [layer.hit?.(at, frames[pane]!)]
      .flat()
      // False for NaN too.
      .flatMap((hit) => (hit && hit.distance >= 0 && hit.distance <= at.reach ? { layer, hit, at, axis } : [])),
  );
  if (!touch || found.some((each) => each.hit.guarded && !hasOnlyMenu(each))) {
    return found;
  }
  return found.filter(
    (each) =>
      each.hit.distance <= REACH.tap || each.hit.drag || each.hit.guarded || (each.hit.menu && hasOnlyMenu(each)),
  );
}

/** Who gets what at a point. */
export interface Reached {
  readonly press: Found | null; // null with a `list`, too
  readonly drag: Found | null; // null: the drag moves the chart
  readonly menu: readonly Found[]; // asked one after the other
  readonly asks: HitList | undefined; // nobody is picked, and it says who is meant
  readonly list: readonly Found[]; // not empty: a press and a menu open `asks` with them
  readonly cursor: string | undefined;
}

/** The one place that decides it, for all modules. `found` as `hitsAt` gives it. */
export function whoGets(found: readonly Found[]): Reached {
  const things = found.filter((each) => !hasOnlyMenu(each));
  const cover = things.find(({ hit }) => hit.covers);
  const lines = things.filter(({ hit }) => !hit.inside);
  // Of insides only the front one, and only if nothing else is there.
  const counted = cover ? [cover] : lines.length ? lines : things.slice(0, 1);
  const nearest = [...counted].sort(byDistance);
  // Nobody is picked: neither of them may be moved by mistake.
  const asks = counted.length > 1 ? counted.find(({ hit }) => hit.guarded)?.hit.guarded : undefined;
  const list = asks ? counted.filter(({ hit }) => hit.title) : [];
  const press = (!asks && nearest.find(({ hit }) => hit.press)) || null;
  const chosen = counted.find(({ hit }) => hit.selected);
  const dragged = chosen ?? (asks ? undefined : nearest.find(({ hit }) => hit.drag));
  const drag = dragged?.hit.drag && !dragged.hit.inside ? dragged : null;
  const first = nearest[0]?.hit;
  return {
    press,
    drag,
    menu: list.length ? [] : [...nearest, ...(cover ? [] : found.filter(hasOnlyMenu).sort(byDistance))],
    asks,
    list,
    cursor: drag
      ? (drag.hit.cursor ?? 'ns-resize')
      : list.length
        ? 'pointer'
        : (first?.cursor ?? (first?.press && 'pointer')),
  };
}

/** `point` in the pane that has this layer now, and whether it is at the upper or lower end. Null if no pane has it. */
export function pointIn(drawn: Drawn | null, layer: Layer, point: Point, touch: boolean): PointInPane | null {
  return (
    drawn &&
    pointInPane(
      drawn,
      drawn.panes.findIndex(({ layers }) => layers.includes(layer)),
      point,
      touch,
    )
  );
}
