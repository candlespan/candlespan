import { wilder } from './averages.ts';
import { skipMissing } from './last.ts';
import type { ScriptBar } from './sdk.ts';

type Prices = Pick<ScriptBar, 'high' | 'low' | 'close'>;

export function rsi(length: number): (value: number) => number {
  const kept = 1 - 1 / length;
  let before = 0;
  let count = 0;
  let gain = 0;
  let loss = 0;
  let still = 0; // bars since the last move
  return skipMissing((value) => {
    const move = count ? value - before : 0;
    const up = Math.max(move, 0) / length;
    const down = Math.max(-move, 0) / length;
    before = value;
    if (count++ <= length) {
      gain += up;
      loss += down;
      if (count <= length) {
        return NaN;
      }
    } else {
      still++;
      // Without a move both shrink alike and the result stays. Shrinking them anyway would end at 0. Not as a power: engines differ in it.
      if (up || down || length === 1) {
        for (; still > 0; still--) {
          gain *= kept;
          loss *= kept;
        }
        gain += up;
        loss += down;
      }
    }
    return gain + loss ? 100 * (gain / (gain + loss)) : 50;
  });
}

export function trueRange(): (bar: Prices) => number {
  let before = NaN;
  return ({ high, low, close }) => {
    if (![high, low, close].every(Number.isFinite)) {
      return NaN;
    }
    const range = Number.isNaN(before) ? high - low : Math.max(high, before) - Math.min(low, before);
    before = close;
    return range;
  };
}

export function atr(length: number): (bar: Prices) => number {
  const range = trueRange();
  const average = wilder(length);
  return (bar) => average(range(bar));
}
