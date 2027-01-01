import { isThrown, reasonOf } from './reason-of.ts';

/** An error for the developer. */
export const because = (message: string, cause: unknown) =>
  new Error(isThrown(cause, Error) ? `${message}: ${reasonOf(cause)}` : message, { cause });

/** `T`: how the caller wants to read it. Nothing is known of its members. */
export const isObject = <T extends object = object>(value: unknown): value is T =>
  typeof value === 'object' && value !== null;

/** So many changes out of `onChange` itself never end. */
const MAX_CALLS = 1000;

/**
 * For an `onChange` of the page. Tells it one value after the other: one that comes while it is told waits until it has
 * returned, or the last one that it gets, and stores, would be an old one. What it throws is reported, and the module
 * goes on. After 1000 calls in one go it is stopped: '"onChange" keeps changing {what}, and is not called for the last
 * change'.
 */
export function tellInOrder<T>(
  onChange: (value: T) => void,
  report: (error: unknown) => void,
  what: string,
): (value: T) => void {
  const waiting: T[] = [];
  return (value) => {
    if (waiting.push(value) > 1) {
      return;
    }
    for (let calls = 0; waiting.length && calls < MAX_CALLS; calls++) {
      try {
        onChange(waiting[0]!);
      } catch (cause) {
        // Such as a full localStorage.
        report(because('"onChange" threw', cause));
      }
      waiting.shift();
    }
    if (!waiting.splice(0).length) {
      return;
    }
    report(new Error(`"onChange" keeps changing ${what}, and is not called for the last change`));
  };
}
