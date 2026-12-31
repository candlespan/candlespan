import type { Clock } from '../clock.ts';
import { because } from '../tell-page.ts';
import { readList, type ReadList } from './read.ts';
import type { Alert, AlertSource } from './types.ts';

/** Milliseconds: a question without an answer has failed. */
export const LIMIT = 30_000;
/** A shorter wait is not worth a word. */
export const SLOW = 1000;
/** From an answer to the next question, where nothing tells of changes. */
export const POLL = 15_000;

/** Lists in a row whose revision is lower than the known one. After that the source has begun to count anew, and is no copy that is behind. */
const BEHIND = 4;

export interface SourceParts {
  readonly source: AlertSource;
  readonly clock: Clock;
  report(error: unknown): void;
  /** There is another list, of the question with this number. */
  took(begun: number): void;
  /** The list, or the state. */
  changed(): void;
}

/** The list of one account. Whatever the source does or throws stays in here, and after `end` nothing of it counts. */
export interface SourceList {
  readonly alerts: readonly Alert[];
  readonly state: 'loading' | 'ready' | 'failed';
  /** The first list takes longer than a moment. */
  readonly isSlow: boolean;
  /** Asks for the list. While it is asked already, once more after that. */
  read(): void;
  /** The number of a question that begins now. */
  begin(): number;
  /** The list of a question that began then. False: what is known is newer. Throws for one that cannot be shown. */
  take(raw: unknown, begun: number): boolean;
  /** Something was written, so what was asked for before now can lack it. */
  wrote(): void;
  /** For who presses "Retry": ends `watch` and begins it again too. */
  retry(): void;
  end(): void;
}

const NONE: readonly Alert[] = Object.freeze([]);

export function listOf({ source, clock, report, took, changed }: SourceParts): SourceList {
  let known: ReadList | null = null;
  let state: SourceList['state'] = 'loading';
  let [isSlow, isEnded, isWatched, isAskedAgain] = [false, false, false, false];
  let count = 0;
  let writtenAt = 0;
  /** The question of the list that is known. */
  let knownFrom = 0;
  let behind = 0;
  let controller: AbortController | null = null; // of the question that waits
  let cancelTimers = () => {};
  let cancelPoll = () => {};
  let endWatch = () => {};
  let watching = 0;

  const begin = () => ++count;

  const take = (raw: unknown, begun: number, isAnew = false) => {
    const next = readList(raw);
    // Without a number of the source the question that began last has the newest answer.
    const isOld =
      known?.rev !== undefined && next.rev !== undefined
        ? next.rev < known.rev && !isAnew
        : begun < Math.max(writtenAt, knownFrom);
    if (isOld) {
      return false;
    }
    known = next;
    knownFrom = begun;
    took(begun);
    return true;
  };

  const poll = () => {
    cancelPoll();
    // One that was behind is asked again also where `watch` tells of changes: it has told of this one already.
    if (isEnded || (isWatched && state === 'ready' && !behind)) {
      return;
    }
    cancelPoll = clock.after(POLL, () => {
      if (!isWatched) {
        listen();
      }
      read();
    });
  };

  const ask = () => {
    if (isEnded) {
      return;
    }
    isAskedAgain = false;
    cancelPoll();
    const own = (controller = new AbortController());
    const { signal } = own;
    const begun = begin();
    const isOver = () => isEnded || controller !== own;
    const over = (next: SourceList['state']) => {
      cancelTimers();
      controller = null;
      state = next;
      isSlow = false;
    };
    const fail = (cause: unknown) => {
      if (isOver()) {
        return;
      }
      const isNews = state !== 'failed';
      over('failed');
      own.abort();
      if (isNews) {
        report(because('"getAlerts" of the source failed', cause));
      }
      poll();
      changed();
    };
    const cancels = [
      clock.after(SLOW, () => {
        if (state !== 'loading') {
          return;
        }
        isSlow = true;
        changed();
      }),
      clock.after(LIMIT, () => fail(new Error(`no answer within ${LIMIT / 1000} seconds`))),
    ];
    cancelTimers = () => cancels.forEach((cancel) => cancel());
    // Not at once: a source can throw.
    void Promise.resolve()
      .then(() => source.getAlerts(signal))
      .then((raw) => {
        if (isOver()) {
          return;
        }
        const isNew = take(raw, begun, behind >= BEHIND);
        if (isNew && behind >= BEHIND) {
          report(new Error('The "rev" of the list has gone back. It has to become higher with each change'));
        }
        behind = isNew ? 0 : behind + 1;
        // Who hears of the list can have ended all of this.
        if (isOver()) {
          return;
        }
        over('ready');
        // Something was written while it was asked.
        if (isAskedAgain || (!isNew && begun < writtenAt)) {
          ask();
        } else {
          poll();
        }
        changed();
      })
      .catch(fail);
  };
  const read = () => {
    if (controller) {
      isAskedAgain = true;
    } else {
      ask();
    }
  };

  const listen = () => {
    const own = ++watching;
    const isOver = () => isEnded || own !== watching;
    const end = endWatch;
    endWatch = () => {};
    end();
    if (!source.watch || isOver()) {
      return;
    }
    let stop: unknown;
    const stopIt = () => {
      try {
        if (typeof stop === 'function') {
          stop();
        }
      } catch (cause) {
        report(because('the end of "watch" of the source threw', cause));
      }
      stop = undefined;
    };
    const lose = () => {
      if (isOver() || !isWatched) {
        return;
      }
      // From now on it is asked every 15 seconds, and each time it can begin to tell again.
      isWatched = false;
      if (!controller) {
        poll();
      }
    };
    endWatch = stopIt;
    isWatched = true;
    let isStarting = true;
    try {
      // One that calls at once is asked anyway.
      stop = source.watch(() => void (isOver() || isStarting || read()), lose);
    } catch (cause) {
      if (isOver()) {
        return;
      }
      if (state !== 'failed') {
        report(because('"watch" of the source threw', cause));
      }
      lose();
    }
    isStarting = false;
    // It has ended in the middle of that call, when nobody knew yet how.
    if (isOver()) {
      stopIt();
    }
  };
  const start = () => {
    listen();
    read();
  };
  const cancelStart = clock.after(0, start);

  return {
    get alerts() {
      return known?.alerts ?? NONE;
    },
    get state() {
      return state;
    },
    get isSlow() {
      return isSlow;
    },
    begin,
    take: (raw, begun) => take(raw, begun),
    read: () => void (isEnded || read()),
    wrote: () => void (writtenAt = begin()),
    retry: () => void (isEnded || start()),
    end() {
      if (isEnded) {
        return;
      }
      // First: a source can call back while it is stopped.
      isEnded = true;
      known = null;
      cancelTimers();
      cancelPoll();
      cancelStart();
      controller?.abort();
      endWatch();
    },
  };
}
