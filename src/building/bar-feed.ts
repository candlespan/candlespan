import type { Datafeed, Interval } from '../types.ts';

/** The part of a datafeed that delivers bars. */
export interface BarFeed extends Pick<Datafeed, 'getBars' | 'subscribeBars'> {
  /** The interval that they are built from. */
  readonly source?: Interval;
}
