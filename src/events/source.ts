import type { Clock } from '../clock.ts';
import { reasonOf } from '../reason-of.ts';
import { because, isObject } from '../tell-page.ts';
import { instantOf } from './groups.ts';
import { cover, type Range } from './range.ts';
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
  /** What is in sight is here, and the days that come are not: their request has failed. */
  readonly isWithoutComing: boolean;
}

export interface Feed extends FeedState {
  /**
   * The dates that are in sight and those that come need `needed`. Asks for `asked`, unless it knows them already. All of `asked` is one
   * question, with a request for each range. The first range is what is in sight, and without its answer the question has failed. The others
   * are what comes, and are not asked for again. Never at once: it is called while a frame is drawn.
   */
  want(needed: readonly Range[], asked: readonly Range[]): void;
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
  /** The last answer with what was told since. Null: a change of it would not be told. */
  let known: { readonly ranges: readonly Range[]; readonly events: Map<string, ChartEvent> } | null = null;
  let state: FeedState['state'] = 'waiting';
  let [isLost, isSlow, isWithoutComing, isEnded] = [false, false, false, false];
  let question = 0;
  let ranges: readonly Range[] | null = null; // of the last question
  let wanted: readonly Range[] | null = null;
  let askedAt = -Infinity;
  let controller = new AbortController();
  let cancelQueue: (() => void) | null = null;
  let cancelTimers = () => {};
  let endWatch = () => {};
  let watching = 0;

  /** Without a date it belongs to every range. */
  const isIn = (event: ChartEvent, ranges: readonly Range[]) => {
    const time = instantOf(event, timezone);
    return time === Infinity || ranges.some(({ from, to }) => from <= time && time < to);
  };
  const merge = () => {
    const all = new Map(given);
    for (const [id, { event }] of told) {
      event ? all.set(id, event) : all.delete(id);
    }
    events = [...all.values()];
    return all;
  };

  /** Forgets the answer, and ends the question that waits for one. */
  const drop = () => {
    cancelTimers();
    question++;
    ranges = null;
    given = new Map();
    events = NONE;
    state = 'waiting';
    isSlow = isWithoutComing = false;
    // Last: it runs code of the source, which can end all of this.
    controller.abort();
  };

  const ask = (next: readonly Range[]) => {
    drop();
    if (isEnded) {
      return;
    }
    ranges = next;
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
    const answers = new Map<Range, readonly ChartEvent[]>();
    /** `cause`: why there is none for the days that come. */
    const finish = (cause?: unknown) => {
      if (isOver()) {
        return;
      }
      if (!answers.has(next[0]!)) {
        return fail(cause);
      }
      cancelTimers();
      given = new Map([...answers.values()].flat().map((event) => [event.id, event]));
      told = new Map([...told].filter(([, each]) => each.question >= own));
      const all = merge();
      known = isLost || !source.watch ? null : { ranges: [...answers.keys()], events: all };
      state = 'here';
      isSlow = false;
      isWithoutComing = answers.size < next.length;
      if (isWithoutComing) {
        controller.abort();
        report(because(`"getEvents" of the source failed for the coming days of "${symbolId}"`, cause));
      }
      changed();
    };
    const cancels = [
      clock.after(SLOW, () => {
        isSlow = true;
        changed();
      }),
      clock.after(LIMIT, () => finish(new Error(`no answer within ${LIMIT / 1000} seconds`))),
    ];
    cancelTimers = () => cancels.forEach((cancel) => cancel());
    // What has no date is in the answer for what is in sight.
    const knownIn = (range: Range) =>
      [...known!.events.values()].filter((event) => instantOf(event, timezone) !== Infinity && isIn(event, [range]));
    const answerFor = async (range: Range, index: number) => {
      if (signal.aborted) {
        return;
      }
      if (index && known && cover(known.ranges, [range])) {
        return void answers.set(range, knownIn(range));
      }
      const request = Object.freeze({ symbolId, available: available as readonly Standard[], ...range });
      const raw = await source.getEvents(request, signal);
      // Who counts the last day too gives a little more, and none of that is in sight.
      const answer = readEvents(raw, limits, 'its answer').filter((event) => isIn(event, next));
      answers.set(range, answer);
    };
    // Not at once: a source can throw.
    void Promise.resolve()
      .then(async () => {
        const [seen, ...coming] = next.map(answerFor);
        // It can fail before the first one, and is no answer without that.
        const end = Promise.all(coming).then(
          () => finish,
          (cause: unknown) => () => finish(cause),
        );
        await seen;
        (await end)();
      })
      .catch(fail);
    changed();
  };

  const hear = (change: unknown) => {
    const { changed: next = [], removed = [] } = (isObject(change) ? change : {}) as {
      changed?: unknown;
      removed?: unknown;
    };
    const flaw = (cause: unknown) =>
      report(because(`"tell" of the source got something that cannot be shown for "${symbolId}"`, cause));
    if (!isObject(change) || !Array.isArray(next) || !Array.isArray(removed)) {
      return flaw(new TypeError('expected { changed, removed } with lists'));
    }
    /** Corrected to another date it leaves these ranges, and is in the answer for that one. */
    const set = (id: string, event: ChartEvent | null) => {
      // Without a question it is in the answer to the one that comes.
      if (ranges) {
        told.set(id, { event: event && isIn(event, ranges) ? event : null, question });
      }
      if (event && known && isIn(event, known.ranges)) {
        known.events.set(id, event);
      } else {
        known?.events.delete(id);
      }
    };
    for (const raw of next) {
      try {
        const event = readEvent(raw, limits);
        set(event.id, event);
      } catch (cause) {
        flaw(cause);
      }
    }
    for (const id of removed) {
      if (typeof id === 'string') {
        set(id, null);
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
      known = null;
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
    get isWithoutComing() {
      return isWithoutComing;
    },
    want(needed, asked) {
      if (isEnded) {
        return;
      }
      wanted = ranges && cover(ranges, needed) ? null : asked;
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
        if (ranges) {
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
      const again = wanted ?? ranges;
      isLost = false;
      known = null;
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
