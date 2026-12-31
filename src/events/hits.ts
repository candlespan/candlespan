import type { Hit, PointerAt } from '../module-types.ts';
import { TARGET } from './groups.ts';
import type { Drawn } from './paint.ts';

/** A finger has a square of 44 px around the middle. A mouse has what is painted, and the chart says how far beside it still counts. */
function distanceTo(
  { sign, halfWidth, halfHeight }: Drawn,
  { x, y, touch }: Pick<PointerAt, 'x' | 'y' | 'touch'>,
): number {
  const [dx, dy] = [Math.abs(x - (touch || !sign.isAtPrice ? sign.x : sign.barX)), Math.abs(y - sign.y)];
  if (touch) {
    return Math.max(dx, dy) <= TARGET / 2 ? 0 : Infinity;
  }
  return Math.hypot(Math.max(0, dx - halfWidth), Math.max(0, dy - halfHeight));
}

/** The sign that is meant at a place: of two, the one whose middle is nearer. Beside each other they are no two things to ask about. */
export function signAt(
  drawn: readonly Drawn[],
  at: Pick<PointerAt, 'x' | 'y' | 'touch' | 'reach'>,
): { drawn: Drawn; distance: number } | null {
  const near = drawn
    .map((each) => ({ drawn: each, distance: distanceTo(each, at) }))
    .filter(({ distance }) => distance <= at.reach);
  const middle = ({ drawn: { sign } }: { drawn: Drawn }) => Math.hypot(sign.x - at.x, sign.y - at.y);
  return near.sort((a, b) => a.distance - b.distance || middle(a) - middle(b))[0] ?? null;
}

export interface HitActions extends Pick<Hit, 'guarded' | 'icon'> {
  /** Another one after every change of the events. */
  revision(): number;
  title(drawn: Drawn): string;
  press(drawn: Drawn): void;
  items(drawn: Drawn): ReturnType<Extract<Hit['items'], (...given: never) => unknown>>;
}

/** What a trader has pressed is what stood there when the press began: once the events are others, it is about nothing any more. */
export function hitOf(
  drawn: Drawn,
  distance: number,
  { revision, title, press, items, guarded, icon }: HitActions,
): Hit {
  const from = revision();
  const isGone = () => revision() !== from;
  return {
    distance,
    guarded,
    icon,
    get title() {
      return isGone() ? undefined : title(drawn);
    },
    press: () => void (isGone() || press(drawn)),
    items: () => (isGone() ? [] : items(drawn).map((item) => ({ ...item, run: () => void (isGone() || item.run()) }))),
  };
}
