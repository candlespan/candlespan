/** `after` returns what takes it back. */
export interface Clock {
  now(): number;
  after(milliseconds: number, run: () => void): () => void;
}

/** A longer time than this ends at once in a browser. */
const LONGEST = 2 ** 31 - 1;

/** performance.now() and setTimeout: a changed wall clock makes no price younger. */
export const systemClock: Clock = {
  now: () => performance.now(),
  after(milliseconds, run) {
    const timer = setTimeout(run, Math.min(milliseconds, LONGEST));
    return () => clearTimeout(timer);
  },
};
