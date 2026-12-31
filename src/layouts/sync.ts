import type { Clock } from '../clock.ts';
import { isShownText, type ShownText } from '../text.ts';
import { sameJson } from '../json.ts';
import { isTime } from '../time/is-time.ts';
import { isObject } from '../tell-page.ts';
import type { LayoutBook } from './book.ts';
import type { Row } from './row.ts';
import { isNewer, NEWER } from './rules.ts';
import type {
  LayoutAnswer,
  LayoutCall,
  LayoutChange,
  LayoutRow,
  LayoutsRefused,
  LayoutsState,
  LayoutStorage,
} from './types.ts';

/** Milliseconds from the last change until it is sent, and from the first one at most. */
const [SOON, LATEST] = [1000, 5000];
const NO_ANSWER = 15_000;
const LONGEST_WAIT = 30_000;

class Refused extends Error {
  constructor(readonly shown: ShownText) {
    super(shown.text);
  }
}

const changeOf = ({ id, rev = 0, value, keep }: Row) => ({ id, basedOn: rev, value, keep }) as LayoutChange;

const isRow = (row: unknown): row is LayoutRow => {
  const { id, rev, value, at } = (row ?? {}) as Partial<LayoutRow>;
  return (
    typeof id === 'string' &&
    id !== '' &&
    Number.isSafeInteger(rev) &&
    isTime(at) &&
    (value === null || isObject(value))
  );
};

/** Many servers write null for a field that they leave out. */
const isRefusal = (answer: object): answer is LayoutsRefused => (answer as Partial<LayoutsRefused>).refused != null;

/** What a page answers is as untrusted as what is stored. */
function rowsOf(
  answer: readonly LayoutAnswer[] | LayoutsRefused,
  isAnswer: (row: unknown) => boolean,
): readonly LayoutAnswer[] {
  if (isObject(answer) && 'refused' in answer && isShownText(answer.refused)) {
    throw new Refused(answer.refused);
  }
  if (Array.isArray(answer) && answer.every(isAnswer)) {
    return answer;
  }
  throw new TypeError(
    'layouts: the storage has to answer with a list of { id, rev, value, at }, or { refused: { text } }',
  );
}

/** Keeps the book of this browser and a storage outside of it the same. What is not sent yet is in the book, so nothing is lost with the page. */
export class LayoutSync {
  private running: Promise<void> | undefined;
  private isAgain = false;
  /** After a failure too: only a load says whether the lost save has arrived. */
  private mustLoad = true;
  private hasLoaded = false;
  private failures = 0;
  private problem: ShownText | null = null;
  /** What the storage did not want, until it is something else. */
  private readonly refused = new Map<string, { readonly value: unknown; readonly shown: ShownText }>();
  private waitsSince: number | null = null;
  private cancel = () => {};
  private abort: AbortController | undefined;
  private isOver = false;

  constructor(
    private readonly book: LayoutBook,
    private readonly storage: LayoutStorage,
    private readonly clock: Clock,
    /** The book or the state is something else now. */
    private readonly changed: () => void,
    private readonly onError: (error: unknown) => void,
  ) {}

  get state(): Pick<LayoutsState, 'saving' | 'loading' | 'problem'> {
    const { unsent } = this.book;
    const refused = [...this.refused.values()][0] ?? (unsent.some(({ value }) => isNewer(value)) && { shown: NEWER });
    return {
      saving: !unsent.length ? 'saved' : this.failures || refused ? 'waiting' : 'saving',
      loading: this.failures && this.mustLoad ? 'not-loaded' : this.hasLoaded ? 'loaded' : 'loading',
      problem: this.problem ?? (refused ? refused.shown : null),
    };
  }

  /** Something has changed in the book. `soon`: milliseconds. */
  later(soon = SOON): void {
    // After a failure the next try has its time.
    if (this.isOver || this.failures || !this.toSend().length) {
      return;
    }
    const now = this.clock.now();
    this.waitsSince ??= now;
    this.plan(Math.min(soon, Math.max(0, this.waitsSince + LATEST - now)));
  }

  /** The storage has something new, or could have. */
  load(): Promise<void> {
    this.mustLoad = true;
    return this.run();
  }

  run(): Promise<void> {
    this.isAgain = true;
    return (this.running ??= this.rounds().finally(() => {
      this.running = undefined;
      if (this.isAgain && !this.failures && !this.isOver) {
        void this.run();
      }
    }));
  }

  /** The page may end now, so nobody waits for an answer. */
  leave(): void {
    const rows = this.isOver ? [] : this.toSend();
    if (!rows.length) {
      return;
    }
    for (const row of rows) {
      this.book.sending(row);
    }
    this.mustLoad = true;
    const { signal } = new AbortController();
    new Promise((start) => start(this.storage.save(rows.map(changeOf), { signal, leaving: true }))).catch(() => {});
  }

  ask<T>(run: (call: LayoutCall) => Promise<T>): Promise<T> {
    const abort = (this.abort = new AbortController());
    return new Promise<T>((resolve, reject) => {
      const cancel = this.clock.after(NO_ANSWER, () => {
        abort.abort();
        reject(new Error(`layouts: the storage did not answer within ${NO_ANSWER / 1000} s`));
      });
      new Promise<T>((start) => start(run({ signal: abort.signal, leaving: false })))
        .then(resolve, reject)
        .finally(cancel);
    });
  }

  end(): void {
    this.isOver = true;
    this.cancel();
    this.abort?.abort();
  }

  private async rounds(): Promise<void> {
    this.cancel();
    this.waitsSince = null;
    try {
      for (let conflicts = 0; this.isAgain && !this.isOver; conflicts++) {
        this.isAgain = false;
        if (this.mustLoad) {
          await this.loadAll();
        }
        await this.saveAll();
        // Not after the load already: a storage that gives and does not take would be asked every second.
        this.failures = 0;
        if (conflicts > 10) {
          throw new Error('layouts: the storage answers with something else than it has stored');
        }
      }
    } catch (error) {
      this.failed(error);
    }
  }

  private async loadAll(): Promise<void> {
    // Before it asks: what is new while the answer is on its way needs another one. After an error `failed` sets it again.
    this.mustLoad = false;
    const before = this.book.rows;
    const rows = rowsOf(await this.ask((call) => this.storage.load(call)), isRow) as readonly LayoutRow[];
    if (this.isOver) {
      return;
    }
    this.book.takeAll(rows, before);
    this.refused.clear();
    this.hasLoaded = true;
    this.problem = null;
    this.changed();
  }

  private async saveAll(): Promise<void> {
    const sent = this.toSend();
    if (!sent.length || this.isOver) {
      return;
    }
    const asked = sent.map((row) => this.book.sending(row));
    const answers = rowsOf(
      await this.ask((call) => this.storage.save(sent.map(changeOf), call)),
      (each) => isObject(each) && (isRefusal(each) ? isShownText(each.refused) : isRow(each)),
    );
    if (this.isOver) {
      return;
    }
    for (const row of asked) {
      const { id, value } = row;
      const answer = answers.find((each) => each.id === id);
      if (!answer) {
        throw new TypeError(`layouts: the storage has no answer for "${id}"`);
      }
      if (isRefusal(answer)) {
        this.refused.set(id, { value, shown: answer.refused });
        this.book.refuse(row);
      } else {
        this.refused.delete(id);
        if (this.book.take(answer, row)) {
          this.refused.set(id, { value, shown: NEWER });
        }
      }
    }
    // First: with the first row of a person the store adds what the charts had before.
    this.changed();
    // What has changed meanwhile, or was put together with something newer.
    if (this.toSend().length) {
      this.isAgain = true;
    }
  }

  /** Without those of a newer version: the page that has changed them sends them, and knows what to do with the answer. */
  private toSend(): readonly Row[] {
    return this.book.unsent.filter(
      ({ id, value }) => !isNewer(value) && (!this.refused.has(id) || !sameJson(this.refused.get(id)!.value, value)),
    );
  }

  private failed(error: unknown): void {
    if (this.isOver) {
      return;
    }
    this.mustLoad = true;
    this.problem = error instanceof Refused ? error.shown : null;
    this.plan(Math.min(1000 * 2 ** this.failures++, LONGEST_WAIT));
    this.changed();
    // The first one of several in a row.
    if (this.failures === 1 && !this.problem) {
      this.onError(error);
    }
  }

  private plan(milliseconds: number): void {
    this.cancel();
    this.cancel = this.clock.after(milliseconds, () => void this.run());
  }
}
