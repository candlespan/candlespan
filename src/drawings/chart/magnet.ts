import type { Frame, PointerAt } from '../../module-types.ts';

/** Where a pointer wants to be. `magnet`: so near a price of its bar takes that one, in CSS pixels, 0 for none. */
export interface Aim {
  readonly x: number;
  readonly y: number;
  /** Keeps a line level. */
  readonly shift: boolean;
  readonly magnet: number;
}

const MOUSE = 8;
const FINGER = 22;

/** Ctrl, on a Mac Cmd, turns the magnet around while it is held. */
export const aimOf = ({ x, y, shift, ctrl, touch }: PointerAt, isOn: boolean): Aim => ({
  x,
  y,
  shift,
  magnet: isOn === ctrl ? 0 : touch ? FINGER : MOUSE,
});

/** The open, high, low or close of this bar that is nearest to `y`. Null: none is near, or there is no bar. */
export function heldPrice(index: number, { y, magnet }: Pick<Aim, 'y' | 'magnet'>, frame: Frame): number | null {
  const bar = frame.bars[index];
  if (!bar || !magnet) {
    return null;
  }
  const away = (price: number) => Math.abs(frame.y(price) - y);
  const [nearest] = [bar.close, bar.open, bar.high, bar.low].sort((a, b) => away(a) - away(b));
  return away(nearest!) <= magnet ? nearest! : null;
}
