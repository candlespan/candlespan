import type { Datafeed, Interval, LiveRequest } from '../types.ts';

/**
 * A built interval has live bars only for who loads its history too. Whoever needs nothing but the prices subscribes to the interval
 * that it is built from. A wrapper that copies the datafeed with a spread keeps it.
 */
export const BUILT_FROM: unique symbol = Symbol.for('candlespan.built-from');

export interface BuildingDatafeed extends Datafeed {
  /** Undefined: these bars are not built. */
  [BUILT_FROM]?(request: LiveRequest): Interval | undefined;
}
