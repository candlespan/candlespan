import type { Clock } from '../clock.ts';
import type { PageLife } from '../page-life.ts';
import { because } from '../tell-page.ts';
import { readInfo, type ReadInfo } from './read-info.ts';
import type { MarketNow, MarketSource } from './types.ts';

/** Milliseconds: a question without an answer has failed, and a failed one is asked again. */
const LIMIT = 30_000;
/** Nobody has told a page that slept for longer than this what it has missed. */
const ASLEEP = 30_000;
/** A shorter wait is not worth a word. */
const SLOW = 1000;

export interface Asking {
  readonly answer: MarketNow['answer'];
  readonly answered: number | null;
  /** What `watch` has told counts more than the answer before it. */
  readonly info: ReadInfo | null;
  /** Whether it is of now: the answer is not old, and the connection not lost. */
  readonly isFresh: boolean;
  /** The same for the status alone: what `watch` has told waits for no answer. */
  readonly isStatusFresh: boolean;
  /** There is no answer yet, for longer than a moment. */
  readonly isSlow: boolean;
  /** Ends `watch` and calls it again, and asks. */
  restart(): void;
  end(): void;
}

export interface Question {
  readonly source: MarketSource;
  readonly symbolId: string;
  /** Milliseconds, 0: never by the clock. */
  readonly again: number;
  readonly isAnyLink: boolean;
  readonly clock: Clock;
  readonly life: Pick<PageLife, 'watch' | 'hidden'>;
  report(error: unknown): void;
  changed(): void;
}

/** Whether an answer says something about a field. Null does, what is missing or cannot be read does not. */
const names = (raw: unknown, next: ReadInfo, name: string) =>
  next[name as keyof ReadInfo] !== undefined || (raw as Record<string, unknown>)[name] === null;

/** Asks a source about one symbol, and again while the page is seen. Whatever the source does or throws stays in here. */
export function askAbout({ source, symbolId, again, isAnyLink, clock, life, report, changed }: Question): Asking {
  const reported = new Set<string>();
  const complain = (message: string, cause?: unknown) => {
    const error = cause === undefined ? new Error(message) : because(message, cause);
    // It is asked every few minutes, and mostly says the same.
    if (reported.has(error.message)) {
      return;
    }
    reported.add(error.message);
    report(error);
  };
  const read = (raw: unknown, from: string) =>
    readInfo(raw, isAnyLink, (reason) => complain(`"${from}" of the source for "${symbolId}": ${reason}`));

  let answer: MarketNow['answer'] = 'waiting';
  let answered: number | null = null;
  let given: ReadInfo | null = null;
  /** By field, with the question after which `watch` has told it. */
  const told = new Map<string, { readonly value: unknown; readonly question: number }>();
  let info: ReadInfo | null = null; // both together
  const merge = () => (info = { ...given, ...Object.fromEntries([...told].map(([name, { value }]) => [name, value])) });
  let question = 0;
  let begun = 0; // the question from which on `watch` has its connection of now
  let controller = new AbortController();
  let isLost = false;
  /** It was asleep or asked to begin anew, and nothing has come since. */
  let isStale = false;
  let isSlow = false;
  let isEnded = false;
  let endWatch = () => {};
  let watching = 0;
  let cancelNext = () => {};
  let cancelLimit = () => {};
  let isDue = false;
  let hiddenSince: number | null = life.hidden ? clock.now() : null;

  const askIn = (wait: number) => {
    cancelNext();
    cancelNext = clock.after(wait, () => {
      if (life.hidden) {
        isDue = true;
      } else {
        ask();
      }
    });
  };

  const ask = () => {
    const own = ++question;
    isDue = false;
    cancelNext();
    cancelLimit();
    controller.abort();
    const { signal } = (controller = new AbortController());
    const settle = (next: ReadInfo | null, raw?: unknown) => {
      if (own !== question || isEnded || signal.aborted) {
        return;
      }
      cancelLimit();
      if (next) {
        given = next;
        for (const [name, { question }] of told) {
          if (question < own && names(raw, next, name)) {
            told.delete(name);
          }
        }
        merge();
        answer = 'here';
        answered = clock.now();
        isStale = isSlow = false;
        if (again) {
          askIn(again);
        }
      } else {
        answer = given ? 'old' : 'failed';
        askIn(LIMIT);
      }
      changed();
    };
    const fail = (cause: unknown) => {
      if (own !== question || isEnded || signal.aborted) {
        return;
      }
      complain(`"info" of the source failed for "${symbolId}"`, cause);
      settle(null);
    };
    cancelLimit = clock.after(LIMIT, () => {
      fail(new Error(`no answer within ${LIMIT / 1000} seconds`));
      controller.abort();
    });
    // Not at once: a source can throw, and nobody has seen that it waits.
    void Promise.resolve()
      .then(() => (signal.aborted ? new Promise<never>(() => {}) : source.info(symbolId, signal)))
      .then((raw) => signal.aborted || settle(read(raw, 'info'), raw), fail);
  };

  const listen = () => {
    const own = ++watching;
    const isOver = () => isEnded || own !== watching;
    const end = endWatch;
    endWatch = () => {};
    end();
    if (!source.watch) {
      return;
    }
    try {
      const stop = source.watch(
        symbolId,
        (raw) => {
          if (isOver()) {
            return;
          }
          const changes = read(raw, 'tell');
          if (!changes) {
            return;
          }
          for (const [name, value] of Object.entries(changes)) {
            told.set(name, { value, question });
          }
          merge();
          if ('status' in changes) {
            isLost = isStale = false;
          }
          changed();
        },
        () => {
          if (isOver()) {
            return;
          }
          isLost = true;
          changed();
        },
      );
      endWatch = () => {
        try {
          if (typeof stop === 'function') {
            stop();
          }
        } catch (cause) {
          complain(`the end of "watch" of the source threw for "${symbolId}"`, cause);
        }
      };
      // It has ended in the middle of that call, when nobody knew yet how.
      if (isEnded) {
        endWatch();
      }
    } catch (cause) {
      isLost = true;
      complain(`"watch" of the source threw for "${symbolId}"`, cause);
    }
  };

  const restart = () => {
    isLost = false;
    isStale = true;
    begun = ++question;
    if (answer === 'failed') {
      answer = 'waiting';
    }
    listen();
    // `watch` can tell something at once, and whoever hears it can end this.
    if (isEnded) {
      return;
    }
    ask();
    changed();
  };

  const endLife = life.watch((woke = false) => {
    if (life.hidden) {
      hiddenSince ??= clock.now();
      return;
    }
    const slept = hiddenSince === null ? 0 : clock.now() - hiddenSince;
    hiddenSince = null;
    if (woke || slept > ASLEEP) {
      restart();
    } else if (isDue) {
      ask();
    }
  });
  const cancelSlow = clock.after(SLOW, () => {
    if (answer !== 'waiting') {
      return;
    }
    isSlow = true;
    changed();
  });
  listen();
  ask();

  /** False for a status that only the connection before has told: a halt can have come since. */
  const isHeard = () => !isLost && !isStale && (told.get('status')?.question ?? begun) >= begun;
  const isNow = () => answer === 'here' && (!again || clock.now() - answered! <= again + LIMIT);

  return {
    get answer() {
      return answer;
    },
    get answered() {
      return answered;
    },
    get info() {
      return info;
    },
    get isFresh() {
      return isHeard() && isNow();
    },
    get isStatusFresh() {
      return isHeard() && (told.has('status') || isNow());
    },
    get isSlow() {
      return isSlow;
    },
    restart,
    end() {
      isEnded = true;
      controller.abort();
      for (const cancel of [endLife, cancelSlow, cancelNext, cancelLimit, endWatch]) {
        cancel();
      }
    },
  };
}
