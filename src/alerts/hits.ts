import type { Hit, PointerAt } from '../module-types.ts';
import { HEIGHT, TARGET } from './labels.ts';
import type { Painted } from './paint.ts';
import type { Alert } from './types.ts';

export interface HitActions extends Pick<Hit, 'guarded' | 'icon'> {
  /** Whether it is still the same one: what a trader has pressed is what stood there when the press began. */
  isThere(alert: Alert): boolean;
  title(alert: Alert): string;
  /** Undefined: nobody can do that here. */
  press?: ((alert: Alert) => void) | undefined;
  drag?: ((alert: Alert, at: PointerAt) => ReturnType<NonNullable<Hit['drag']>>) | undefined;
  items(alert: Alert): ReturnType<Extract<Hit['items'], (...given: never) => unknown>>;
}

type At = Pick<PointerAt, 'x' | 'y' | 'touch' | 'reach'>;

/** A finger has at least 44 px around the middle. A mouse has what is painted, and the chart says how far beside it still counts. */
export function distanceTo({ label, halfWidth }: Painted, { x, y, touch }: At): number {
  const [dx, dy] = [Math.abs(x - label.x), Math.abs(y - label.y)];
  if (touch) {
    return dx <= Math.max(halfWidth, TARGET / 2) && dy <= TARGET / 2 ? 0 : Infinity;
  }
  return Math.hypot(Math.max(0, dx - halfWidth), Math.max(0, dy - HEIGHT / 2));
}

/**
 * Every alert that is in reach, with its line or its label. A count gives all of its members, and the chart asks which one is meant.
 * Only the label of a single one is a grip: a line of dots is moved by mistake.
 */
export function hitsAt(
  painted: readonly Painted[],
  at: At,
  { isThere, title, press, drag, items, guarded, icon }: HitActions,
): Hit[] {
  return painted.flatMap((each) => {
    const { placed } = each.label;
    const toLabel = distanceTo(each, at);
    const isGrip = placed.length === 1 && toLabel <= at.reach;
    return placed.flatMap(({ alert, y }): Hit[] => {
      const distance = Math.min(toLabel, Math.abs(at.y - y));
      if (distance > at.reach) {
        return [];
      }
      return [
        {
          distance,
          guarded,
          icon,
          get title() {
            return isThere(alert) ? title(alert) : undefined;
          },
          ...(press && { press: () => void (isThere(alert) && press(alert)) }),
          ...(drag && isGrip && { drag: (from) => drag(alert, from) }),
          items: () =>
            isThere(alert)
              ? items(alert).map((item) => ({ ...item, run: () => void (isThere(alert) && item.run()) }))
              : [],
        },
      ];
    });
  });
}
