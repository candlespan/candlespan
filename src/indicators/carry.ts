import { isSameAt, samePricesAndVolume } from '../same-bar.ts';
import type { Bar } from '../types.ts';
import type { Values } from './define.ts';

/** The bars that a run got, and all values of its answer, also those that are hidden. */
export interface Answered {
  readonly bars: readonly Bar[];
  readonly complete: boolean;
  readonly warmup: number;
  readonly values: Values;
}

export interface Fit {
  /** The place of the first bar of the run among the bars now, -1 if it is gone. */
  readonly shift: number;
  /** So many bars of the run, from its first one on, are as the run got them. */
  readonly same: number;
  /** The place of its newest bar if all bars before that are the same, else -1. Also if it was closed and has other prices now. */
  readonly newest: number;
}

/** `run` has at least one bar. */
export function fitOf(run: readonly Bar[], bars: readonly Bar[]): Fit {
  const first = run[0]!.time;
  const shift = bars.findIndex(({ time }) => time >= first);
  if (bars[shift]?.time !== first) {
    return { shift: -1, same: 0, newest: -1 };
  }

  const last = run.length - 1;
  let same = 0;
  while (same < last && isSameAt(run, same, bars, shift + same)) {
    same++;
  }
  const newest = shift + last;
  if (same < last || bars[newest]?.time !== run[last]!.time) {
    return { shift, same, newest: -1 };
  }
  if (isSameAt(run, last, bars, newest)) {
    return { shift, same: same + 1, newest };
  }
  const isCorrected = run[last]!.closed === true && !samePricesAndVolume(run[last]!, bars[newest]);
  return { shift, same, newest: isCorrected ? -1 : newest };
}

/** The values that may be drawn now, one per bar. `late`: also the one at `fit.newest`, if that bar has changed since. */
export function carry(answered: Answered, fit: Fit, now: { bars: number; complete: boolean }, late: boolean): Values {
  // `complete` of the run is not enough: after a reload nobody knows whether there are older bars.
  const beginsHistory = answered.complete && now.complete && fit.shift === 0;
  const from = beginsHistory ? 0 : answered.warmup;
  const until = late && fit.newest >= 0 ? answered.bars.length : fit.same;
  const placed = (values: Float64Array) => {
    const drawn = new Float64Array(now.bars).fill(NaN);
    for (let i = from; i < until; i++) {
      drawn[fit.shift + i] = values[i]!;
    }
    return drawn;
  };
  return Object.fromEntries(Object.entries(answered.values).map(([plot, values]) => [plot, placed(values)]));
}
