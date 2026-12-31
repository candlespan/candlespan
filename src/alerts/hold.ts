import type { Frame, Hold, PointerAt } from '../module-types.ts';
import { nearest } from './values.ts';
import type { Alert } from './types.ts';

export interface HeldAlert {
  readonly alert: Alert;
  price: number;
  /** Of the last picture. The pointer can have gone on since, to a price that nobody has read. */
  drawn: number;
}

export interface HoldParts {
  /** The one that is held, or null. The next picture shows it. */
  show(held: HeldAlert | null): void;
  /** Whether the alert is still the one that was grabbed. */
  isThere(alert: Alert): boolean;
  readonly tickSize: number;
  /** The newest one: the pane can get another height meanwhile. */
  frame(): Frame;
  drop(alert: Alert, price: number): void;
  /** The price stands at the upper or lower end of the plot, so nobody has chosen it yet. */
  ask(alert: Alert, price: number): void;
}

/** A bell that a trader moves. Nothing is written before the release, and then the price that was read. */
export function holdAlert(
  alert: Alert,
  start: PointerAt,
  { show, isThere, tickSize, frame, drop, ask }: HoldParts,
): Hold {
  const { price } = alert.rule;
  const offset = start.y - frame().y(price);
  const held: HeldAlert = { alert, price, drawn: price };
  const priceAt = (y: number) => {
    const now = frame();
    const place = Math.max(0, Math.min(now.height, y - offset));
    // Where it began it has all of its digits, though they may be on no step.
    if (Math.abs(place - now.y(price)) < 1) {
      return price;
    }
    const next = nearest(now.value(place), tickSize);
    return Number.isFinite(now.y(next)) ? next : held.price;
  };
  return {
    move({ y }) {
      if (!isThere(alert)) {
        return show(null);
      }
      held.price = priceAt(y);
      show(held);
    },
    release({ edge }) {
      show(null);
      if (held.drawn === price || !isThere(alert)) {
        return;
      }
      if (edge) {
        ask(alert, held.drawn);
      } else {
        drop(alert, held.drawn);
      }
    },
    cancel: () => show(null),
  };
}
