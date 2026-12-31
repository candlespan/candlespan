import type { Logarithm } from '../module-types.ts';

/**
 * Asked thousands of times in a frame, also by layers of other modules. So it never throws: `fail` hears of the first
 * failure, and after it every place is NaN and there are no ticks.
 */
export function guardLogarithm(logarithm: Logarithm, fail: (cause: unknown) => void): Logarithm {
  let failed = false;
  const guard = <T>(ask: () => T, none: T): T => {
    if (failed) {
      return none;
    }
    try {
      return ask();
    } catch (cause) {
      failed = true;
      fail(cause);
      return none;
    }
  };
  const number = (name: 'to' | 'from', given: number) =>
    guard(() => {
      const result: unknown = logarithm[name](given);
      // A layer may ask for the price far above the pane, and there it can be too large for a number.
      if (typeof result === 'number' && (Number.isFinite(result) || (name === 'from' && !Number.isNaN(result)))) {
        return result;
      }
      throw new TypeError(`"${name}" gave ${typeof result === 'number' ? result : typeof result} for ${given}`);
    }, NaN);
  return {
    to: (price) => number('to', price),
    from: (place) => number('from', place),
    ticks: (...given) =>
      guard(() => {
        const ticks: unknown = logarithm.ticks(...given);
        if (Array.isArray(ticks) && ticks.every((tick) => typeof tick === 'number')) {
          return ticks;
        }
        throw new TypeError('"ticks" gave no list of numbers');
      }, []),
  };
}
