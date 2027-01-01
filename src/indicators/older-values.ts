import { differs, largestOf } from '../nearly.ts';
import { fitOf, type Answered } from './carry.ts';

/** Whether a closed bar that both answers show has another value, now that older bars are in front: what was shown before was not certain. */
export function changedByOlder(before: Answered, now: Answered): boolean {
  const { shift, same } = fitOf(before.bars, now.bars);
  if (shift <= 0) {
    return false;
  }
  const from = Math.max(before.warmup, now.warmup - shift);
  // The last one can have been open.
  const until = Math.min(same, before.bars.length - 1);
  return Object.entries(now.values).some(([plot, values]) => {
    const old = before.values[plot];
    const largest = largestOf(values);
    for (let i = from; i < until; i++) {
      if (differs(values[shift + i]!, old?.[i] ?? NaN, largest)) {
        return true;
      }
    }
    return false;
  });
}
