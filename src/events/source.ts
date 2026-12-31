import type { Clock } from '../clock.ts';
import { reasonOf } from '../reason-of.ts';
import { because, isObject } from '../tell-page.ts';
import { instantOf } from './groups.ts';
import { covers, type Range } from './range.ts';
import { readEvent, readEvents } from './read.ts';
import type { ChartEvent, EventSource, Standard } from './types.ts';

/** Milliseconds: a question without an answer has failed. */
const LIMIT = 30_000;
/** A shorter wait is not worth a word. */
const SLOW = 1000;
/** Between two questions while the chart is moved. */
const PAUSE = 100;

export interface FeedState {
  /** A new list with every change. Empty until all of a range is known. */
  readonly events: readonly ChartEvent[];
  readonly state: 'waiting' | 'here' | 'failed';
  /** The connection of the source is gone. What is known stays. */
  readonly isLost: boolean;
  /** It waits for longer than a moment. */
  readonly isSlow: boolean;
}

export interface Feed extends FeedState {
  /** The dates that are in sight need `needed`. Asks for `asked`, unless it knows them already. Never at once: it is called while a frame is drawn. */
  want(needed: Range, asked: Range): void;
  /** Ends `watch` and begins it again, and asks again. */
  retry(): void;
  end(): void;
}

export interface Question {
  readonly source: EventSource;
  readonly symbolId: string;
  readonly timezone: string;
  readonly available: readonly string[];
  readonly clock: Clock;
  report(error: unknown): void;
  changed(): void;
}

const NONE: readonly ChartEvent[] = [];

/** What a source of the page knows about one symbol. Whatever the source does or throws stays in here, and after `end` nothing of it counts. */
export function askSource({ source, symbolId, timezone, available, clock, report, changed }: Question): Feed {
  const limits = { symbolId, available };
  let given = new Map<string, ChartEvent>();
  /** What `watch` has told, with the question before it. Null: it is gone. */
  let told = new Map<string, { readonly event: ChartEvent | null; readonly question: number }>();
  let events = NONE;
  let state: FeedState['state'] = 'waiting';
  let [isLost, isSlow, isEnded] = [false, false, false];
  let question = 0;
  let range: Range | null = null; // of the last question
  let wanted: Range | null = null;
  let askedAt = -Infinity;
  let controller = new AbortController();
  let cancelQueue: (() => void) | null = null;
  let cancelTimers = () => {};
  let endWatch = () => {};
  let watching = 0;

  /** Without a date it belongs to every range. */
  const isIn = (event: ChartEvent, { from, to }: Range) => {
    const time = instantOf(event, timezone);
    return time === Infinity || (from <= time && time < to);
  };
  const merge = () => {
    const all = new Map(given);
    for (const [id, { event }] of told) {
      event ? all.set(id, event) : all.delete(id);
    }
    events = [...all.values()];
  };

  /** Forgets the answer, and ends the question that waits for one. */
  const drop = () => {
    cancelTimers();
    question++;
    range = null;
    given = new Map();
    events = NONE;
    state = 'waiting';
    isSlow = false;
    // Last: it runs code of the source, which can end all of this.
    controller.abort();
  };

  const ask = (next: Range) => {
    drop();
    if (isEnded) {
      return;
    }
    range = next;
    askedAt = clock.now();
    const own = question;
    const { signal } = (controller = new AbortController());
    const isOver = () => isEnded || own !== question || state !== 'waiting';
    const fail = (cause: unknown) => {
      if (isOver()) {
        return;
      }
      cancelTimers();
      state = 'failed';
      isSlow = false;
      controller.abort();
      report(because(`"getEvents" of the source failed for "${symbolId}"`, cause));
      changed();
    };
    const cancels = [
      clock.after(SLOW, () => {
        isSlow = true;
        changed();
      }),
      clock.after(LIMIT, () => fail(new Error(`no answer within ${LIMIT / 1000} seconds`))),
    ];
    cancelTimers = () => cancels.forEach((cancel) => cancel());
    const request = Object.freeze({
      symbolId,
      available: available as readonly Standard[],
      from: next.from,
      to: next.to,
    });
    // Not at once: a source can throw.
    void Promise.resolve()
      .then(() => (signal.aborted ? NONE : source.getEvents(request, signal)))
      .then((raw) => {
        if (isOver()) {
          return;
        }
        // Who counts the last day too gives a little more, and none of that is in sight.
        const answer = readEvents(raw, limits, 'its answer').filter((event) => isIn(event, next));
        cancelTimers();
        given = new Map(answer.map((event) => [event.id, event]));
        told = new Map([...told].filter(([, each]) => each.question >= own));
        merge();
        state = 'here';
        isSlow = false;
        changed();
      })
      .catch(fail);
    changed();
  };

  const hear = (change: unknown) => {
    // It is in the answer to the question that comes.
    if (!range) {
      return;
    }
    const { changed: next = [], removed = [] } = (isObject(change) ? change : {}) as {
      changed?: unknown;
      removed?: unknown;
    };
    const flaw = (cause: unknown) =>
      report(because(`"tell" of the source got something that cannot be shown for "${symbolId}"`, cause));
    if (!isObject(change) || !Array.isArray(next) || !Array.isArray(removed)) {
      return flaw(new TypeError('expected { changed, removed } with lists'));
    }
    for (const raw of next) {
      try {
        const event = readEvent(raw, limits);
        // Corrected to another date it leaves this range, and is in the answer for that one.
        told.set(event.id, { event: isIn(event, range) ? event : null, question });
      } catch (cause) {
        flaw(cause);
      }
    }
    for (const id of removed) {
      if (typeof id === 'string') {
        told.set(id, { event: null, question });
      } else {
        flaw(new TypeError(`an id is a text, got ${reasonOf(id)}`));
      }
    }
    if (state !== 'here') {
      return;
    }
    merge();
    changed();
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
        report(because(`the end of "watch" of the source threw for "${symbolId}"`, cause));
      }
      stop = undefined;
    };
    const lose = () => {
      if (isOver() || isLost) {
        return;
      }
      isLost = true;
      changed();
    };
    endWatch = stopIt;
    try {
      stop = source.watch(symbolId, (change) => void (isOver() || hear(change)), lose);
    } catch (cause) {
      if (isOver()) {
        return;
      }
      report(because(`"watch" of the source threw for "${symbolId}"`, cause));
      lose();
    }
    // It has ended in the middle of that call, when nobody knew yet how.
    if (isOver()) {
      stopIt();
    }
  };

  const cancelStart = clock.after(0, listen);

  return {
    get events() {
      return events;
    },
    get state() {
      return state;
    },
    get isLost() {
      return isLost;
    },
    get isSlow() {
      return isSlow;
    },
    want(needed, asked) {
      if (isEnded) {
        return;
      }
      wanted = range && covers(range, needed) ? null : asked;
      if (!wanted || cancelQueue) {
        return;
      }
      const begin = () => {
        cancelQueue = null;
        if (wanted) {
          ask(wanted);
        }
      };
      cancelQueue = clock.after(0, () => {
        cancelQueue = null;
        if (!wanted) {
          return;
        }
        // A part of what is in sight would look like all of it.
        if (range) {
          drop();
          changed();
        }
        const wait = askedAt + PAUSE - clock.now();
        if (wait <= 0) {
          begin();
        }
        // `changed` can have ended it.
        else if (!isEnded) {
          cancelQueue = clock.after(wait, begin);
        }
      });
    },
    retry() {
      if (isEnded) {
        return;
      }
      const again = wanted ?? range;
      isLost = false;
      listen();
      if (again && !isEnded) {
        ask(again);
      }
    },
    end() {
      if (isEnded) {
        return;
      }
      // First: a source can call back while it is stopped.
      isEnded = true;
      events = NONE;
      cancelTimers();
      cancelStart();
      cancelQueue?.();
      controller.abort();
      endWatch();
    },
  };
}
