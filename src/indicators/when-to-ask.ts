import { samePricesAndVolume } from '../same-bar.ts';
import type { Bar } from '../types.ts';
import type { Checked } from './answer.ts';
import { fitOf } from './carry.ts';
import type { LaterIndicator } from './later.ts';

/** The bars that a run gets. With `runs: 'close'` only closed ones, and the last one says so. */
export function barsFor({ runs }: LaterIndicator, bars: readonly Bar[]): readonly Bar[] {
  if (runs === 'price' || !bars.length || bars.at(-1)!.closed) {
    return bars;
  }
  const last = bars.at(-2);
  if (!last || last.closed) {
    return Object.freeze(bars.slice(0, -1));
  }
  return Object.freeze([...bars.slice(0, -2), Object.freeze({ ...last, closed: true })]);
}

/** The bars of a run, and whether they were all there are. */
export interface Asked {
  readonly bars: readonly Bar[];
  readonly complete: boolean;
}

export type Outcome = Checked | { readonly type: 'failed' };

/** The time of the newest bar that changes no more. */
const closedAt = (bars: readonly Bar[]) => (bars.at(-1)!.closed ? bars.at(-1) : bars.at(-2))?.time ?? -Infinity;

/** Whether the newest bar is another one, or has another price, volume or end. */
export const isBehind = (run: readonly Bar[], bars: readonly Bar[]) =>
  !samePricesAndVolume(run.at(-1)!, bars.at(-1)) || !run.at(-1)!.closed !== !bars.at(-1)!.closed;

/** Whether to call again. `last` is the call before, and `outcome` how it ended. A failure has its own times besides this. */
export function isNews(last: Asked, outcome: Outcome | null, { bars, complete }: Asked): boolean {
  switch (outcome?.type) {
    case 'failed':
      // Not an older bar that has come in front of a single open one.
      return closedAt(bars) > closedAt(last.bars) && closedAt(bars) >= last.bars.at(-1)!.time;
    case 'problem':
      // Bars can also go from the middle of them, or be others there.
      return (
        outcome.again === 'bars' &&
        (complete !== last.complete ||
          bars.length !== last.bars.length ||
          bars.some(({ time }, i) => time !== last.bars[i]!.time))
      );
    case 'more':
      return bars.length >= outcome.bars || complete;
    default:
      return (
        complete !== last.complete || bars.length !== last.bars.length || fitOf(last.bars, bars).same < bars.length
      );
  }
}
