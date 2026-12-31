import type { Crossing } from './types.ts';

/** Whether one seen price after the other goes over a level, or arrives at it. One that stands on it already does not. */
export const crosses = (when: Crossing, level: number, before: number, now: number): boolean =>
  (when !== 'down' && before < level && now >= level) || (when !== 'up' && before > level && now <= level);

/** Counting in ticks is off by one of these at most, and an addition or two may follow it. */
const FLOAT_ERROR = 4 * Number.EPSILON;

/**
 * Whether two prices are one but for a float error: a datafeed that counts in ticks says 57 * 0.01, which is a hair more than 0.57. That is
 * a millionth of a tick, or the error that a number as large as this has by itself, but never as much as a tick: that is another price, and
 * so is one that is finer than the tick.
 */
export const isSamePrice = (a: number, b: number, tickSize: number): boolean =>
  Math.abs(a - b) <= Math.min(tickSize / 4, Math.max(tickSize * 1e-6, Math.abs(b) * FLOAT_ERROR));

/** A price to compare with a level: the level itself when only a float error is between them. */
export const onLevel = (price: number, level: number, tickSize: number): number =>
  isSamePrice(price, level, tickSize) ? level : price;
