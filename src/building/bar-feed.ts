import type { Datafeed } from '../types.ts';

/** The part of a datafeed that delivers bars. */
export type BarFeed = Pick<Datafeed, 'getBars' | 'subscribeBars'>;
