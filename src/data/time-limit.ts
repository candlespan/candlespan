import { systemClock } from '../clock.ts';
import type { Datafeed } from '../types.ts';

/** For one call of the integrator's code. */
export const CALL_LIMIT = 60_000;

/**
 * How long a whole answer may take. For a datafeed that keeps CALL_LIMIT itself, for each of the calls that one answer
 * may need. A wrapper that copies the datafeed with a spread keeps it.
 */
export const ANSWER_LIMIT: unique symbol = Symbol.for('candlespan.answer-limit');

export interface LimitedDatafeed extends Datafeed {
  [ANSWER_LIMIT]?: number;
}

export const lateError = (limit = CALL_LIMIT) => new Error(`no answer within ${limit / 1000} seconds`);

/**
 * Rejects when no answer comes in time: a lost one must not stop the chart for good. The call has a signal of its own,
 * which is aborted then too, because a lost request keeps one of the few connections that a browser has per host.
 * `given`: the milliseconds, or the datafeed that is called.
 */
export async function inTime<T>(
  given: number | LimitedDatafeed,
  call: (signal: AbortSignal) => T | Promise<T>,
  signal: AbortSignal,
  clock = systemClock,
): Promise<T> {
  signal.throwIfAborted();
  const limit = typeof given === 'number' ? given : (given[ANSWER_LIMIT] ?? CALL_LIMIT);
  const own = new AbortController();
  let cancel = () => {};
  const late = new Promise<never>((_resolve, reject) => {
    cancel = clock.after(limit, () => {
      const error = lateError(limit);
      reject(error); // first: the datafeed may reject at once when it hears of the abort
      own.abort(error);
    });
  });
  const stop = () => {
    cancel();
    own.abort(signal.reason);
  };
  // Also after the answer: the signal of a chart that is gone is aborted.
  signal.addEventListener('abort', stop, { once: true });
  try {
    return await Promise.race([call(own.signal), late]);
  } catch (error) {
    signal.removeEventListener('abort', stop); // or a chart that asks again for hours would keep one for each try
    throw error;
  } finally {
    cancel();
  }
}
