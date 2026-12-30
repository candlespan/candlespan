import { CALL_LIMIT, lateError } from '../data/time-limit.ts';
import { reasonOf } from '../reason-of.ts';

/**
 * One call to foreign code that answers through callbacks, possibly at once, twice, never, by throwing,
 * or by rejecting the promise it returns (an `async` method).
 * The first answer wins; an abort rejects without waiting for one, and so does the time limit.
 */
export function foreignCall<T>(
  signal: AbortSignal,
  start: (resolve: (value: T) => void, reject: (reason: unknown) => void) => unknown,
): Promise<T> {
  return new Promise<T>((resolve, reject) => {
    signal.throwIfAborted();
    const abort = () => {
      clearTimeout(timer);
      reject(signal.reason);
    };
    signal.addEventListener('abort', abort, { once: true });
    const timer = setTimeout(() => fail(lateError()), CALL_LIMIT);
    const done = () => {
      clearTimeout(timer);
      signal.removeEventListener('abort', abort);
    };
    const succeed = (value: T) => {
      done();
      resolve(value);
    };
    const fail = (reason: unknown) => {
      done();
      reject(reason instanceof Error ? reason : new Error(reasonOf(reason)));
    };
    try {
      Promise.resolve(start(succeed, fail)).catch(fail);
    } catch (error) {
      fail(error);
    }
  });
}
