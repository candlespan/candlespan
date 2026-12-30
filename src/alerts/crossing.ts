import type { Crossing } from './types.ts';

/** Whether one seen price after the other goes over a level, or arrives at it. One that stands on it already does not. */
export const crosses = (when: Crossing, level: number, before: number, now: number): boolean =>
  (when !== 'down' && before < level && now >= level) || (when !== 'up' && before > level && now <= level);
