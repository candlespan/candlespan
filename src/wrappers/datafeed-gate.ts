import type { Datafeed } from '../index.ts';
import { ChangeWatch } from './change-watch.ts';

const QUIET = 10_000;
const LONGEST = 30_000;

/**
 * Protects the server of the broker from an app that creates a datafeed on every render or check. A new datafeed loads
 * all data again, that changes the state of the chart, and an app that keeps the state renders again: an endless loop.
 */
export class DatafeedGate {
  private readonly now: () => number;
  private readonly watch: ChangeWatch;
  private changedAt = 0;
  private pause = 0;
  private until = 0; // the end of that pause
  private used = true; // whether a datafeed has had its turn since that pause began

  /** `now` in milliseconds. */
  constructor(now: () => number, warn: (message: string) => void) {
    this.now = now;
    this.watch = new ChangeWatch(
      'datafeed',
      'A new one loads all data again, and now has to wait for that.',
      now,
      warn,
    );
  }

  /**
   * To be called for every change. When there are too many, the datafeed it returns waits for the end of the pause. The
   * next one begins only after a datafeed has had its turn, so the newest gets it however many there are.
   */
  pass(datafeed: Datafeed): Datafeed {
    const now = this.now();
    // Longer after a long pause: the loop that it slows down is quiet as long as it lasts.
    if (now - this.changedAt >= Math.max(QUIET, 2 * this.pause)) {
      this.pause = 0;
      this.used = true;
    }
    this.changedAt = now;
    const often = this.watch.changed();
    if ((this.pause || often) && this.used) {
      this.pause = Math.min(2 * this.pause || 1000, LONGEST);
      this.until = now + this.pause;
      this.used = false;
    }
    return this.pause ? this.closed(datafeed, this.until) : datafeed;
  }

  /** The chart asks for the symbol before anything else. */
  private closed(datafeed: Datafeed, until: number): Datafeed {
    return {
      ...datafeed, // also how long it may take for an answer
      resolveSymbol: async (symbol, signal) => {
        await wait(until - this.now(), signal);
        signal.throwIfAborted();
        this.used = true;
        return datafeed.resolveSymbol(symbol, signal);
      },
      getBars: (request, signal) => datafeed.getBars(request, signal),
      subscribeBars: (request, handlers) => datafeed.subscribeBars(request, handlers),
    };
  }
}

/** Ends early when `signal` is aborted. It does not reject then: zone.js would report that before anybody can catch it. */
function wait(milliseconds: number, signal: AbortSignal): Promise<void> | void {
  if (milliseconds <= 0 || signal.aborted) {
    return;
  }
  return new Promise((resolve) => {
    const timer = setTimeout(resolve, milliseconds);
    signal.addEventListener('abort', () => {
      clearTimeout(timer);
      resolve();
    });
  });
}
