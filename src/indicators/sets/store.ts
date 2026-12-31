import type { Clock } from '../../clock.ts';
import { isObject } from '../../tell-page.ts';
import type { ShownText } from '../../text.ts';
import { isShownText } from '../later.ts';
import { EMPTY, hasChange, readRow, SetProblem, type Edit } from './book.ts';
import type { SetAnswer, SetBook, SetCall, SetRow, SetStorage } from './stored.ts';
import { texts } from './texts.ts';

const NO_ANSWER = 15_000;
/** Of one change, each after somebody else was first. */
const TRIES = 5;

export interface StoreState {
  readonly book: SetBook;
  readonly loading: boolean;
  readonly saving: boolean;
  readonly problem: ShownText | null;
}

/** `value` as it will be read again. Otherwise one odd input of an indicator that waits would take all sets away. */
function readable(row: SetRow, value: SetBook): SetBook {
  try {
    return readRow({ ...row, value }).value;
  } catch {
    throw new SetProblem({ text: texts.unsavable });
  }
}

/** The sets of one trader, for all charts that share them. Asks the storage only while somebody watches. */
export class SetStore {
  private row: SetRow | undefined;
  private saving = 0; // also those that wait for the one before
  private problem: ShownText | null = null;
  private readonly listeners = new Set<() => void>();
  private loadingNow: Promise<void> | undefined;
  private isStale = false; // something came while it was loading
  private last: Promise<unknown> = Promise.resolve(); // of the changes, one after the other
  private life: AbortController | undefined; // from the first one who watches until nobody does, and nothing is on its way
  private readonly storage: SetStorage;
  private readonly clock: Clock;
  private readonly report: (error: unknown) => void;

  /** `report` hears what a storage throws. What it refuses is for the trader. */
  constructor(storage: SetStorage, clock: Clock, report: (error: unknown) => void) {
    this.storage = storage;
    this.clock = clock;
    this.report = report;
  }

  get state(): StoreState {
    return {
      book: this.row?.value ?? EMPTY,
      loading: !this.row && !this.problem,
      saving: this.saving > 0,
      problem: this.problem,
    };
  }

  watch(listener: () => void): () => void {
    this.listeners.add(listener);
    if (!this.life) {
      this.begin();
    } else if (this.listeners.size === 1) {
      void this.load();
    }
    return () => {
      if (this.listeners.delete(listener)) {
        this.rest();
      }
    };
  }

  /** Never rejects: `state` has the problem. Asked for while it runs, it runs once more. */
  load(): Promise<void> {
    this.isStale = true;
    return (this.loadingNow ??= this.loadAll());
  }

  /** Stores what `edit` makes of the newest book. Rejects with why nothing was stored. It goes on although nobody watches any more. */
  change(edit: Edit): Promise<void> {
    this.saving++;
    const run = async () => {
      this.tell();
      try {
        await this.store(edit);
      } catch (cause) {
        // No chart is left to say it.
        if (cause instanceof SetProblem && !this.listeners.size) {
          this.report(cause);
        }
        throw cause;
      } finally {
        this.saving--;
        this.tell();
        this.rest();
      }
    };
    const done = this.last.then(run);
    this.last = done.catch(() => {});
    return done;
  }

  private rest(): void {
    if (this.listeners.size || this.saving) {
      return;
    }
    this.life?.abort();
    this.life = undefined;
  }

  private begin(): void {
    const { signal } = (this.life = new AbortController());
    // Before it loads, or a change between the two would be lost.
    let stop: (() => void) | undefined;
    try {
      stop = this.storage.watch?.(() => void (signal.aborted || this.load()));
    } catch (cause) {
      // The sets are loaded all the same whenever somebody looks.
      this.report(cause);
    }
    const look = () => void (document.hidden || this.load());
    if (typeof document !== 'undefined') {
      document.addEventListener('visibilitychange', look, { signal });
    }
    if (stop) {
      signal.addEventListener('abort', stop);
    }
    void this.load();
  }

  private async loadAll(): Promise<void> {
    try {
      while (this.isStale) {
        this.isStale = false;
        const [signal, asked] = [this.life?.signal, this.row];
        try {
          const row = await this.ask((call) => this.storage.load(call), signal);
          if (signal?.aborted) {
            continue;
          }
          this.take(row, asked);
        } catch (cause) {
          if (signal?.aborted) {
            continue;
          }
          this.problem = this.shownOf(cause);
        }
        this.tell();
      }
    } finally {
      // In the same step, or whoever comes right after it would wait for a load that is over.
      this.loadingNow = undefined;
    }
  }

  private async store(edit: Edit): Promise<void> {
    if (!this.row || this.problem) {
      await this.load();
    }
    if (this.problem || !this.row) {
      throw new SetProblem(this.problem ?? { text: texts.silent });
    }
    for (let i = 0; i < TRIES; i++) {
      const asked: SetRow = this.row;
      // Throws if it does not fit any more.
      const change = { id: 'sets', basedOn: asked.rev, value: readable(asked, edit(asked.value)) } as const;
      const isIn = (book: SetBook) => hasChange(book, asked.value, change.value);
      let row: SetRow;
      try {
        row = await this.ask((call) => this.storage.save(change, call));
      } catch (cause) {
        const shown = this.shownOf(cause);
        if (cause instanceof SetProblem) {
          throw cause;
        }
        // It can have been stored, and only the answer was lost.
        await this.load();
        if (this.row !== asked && isIn(this.row.value)) {
          return;
        }
        throw new SetProblem(shown);
      }
      this.take(row, asked);
      if (isIn(row.value)) {
        return;
      }
      // Somebody else was first: once more, on what is there now.
    }
    throw new SetProblem({ text: texts.gone });
  }

  /**
   * An answer that has overtaken a newer one says nothing. But somebody can have taken all of this trader away, and perhaps begun anew.
   * `asked`: what was here when it was asked for.
   */
  private take(row: SetRow, asked: SetRow | undefined): void {
    this.problem = null;
    if (!this.row || row.rev >= this.row.rev || row.at > this.row.at || (!row.rev && this.row === asked)) {
      this.row = row;
    }
  }

  private async ask(run: (call: SetCall) => Promise<SetAnswer>, life?: AbortSignal): Promise<SetRow> {
    const abort = new AbortController();
    const answer = await new Promise<SetAnswer>((resolve, reject) => {
      const give = (reason: string) => {
        abort.abort();
        reject(new Error(reason));
      };
      life?.addEventListener('abort', () => give('indicatorSets: no chart needs the sets any more'), {
        signal: abort.signal,
      });
      const cancel = this.clock.after(NO_ANSWER, () =>
        give(`indicatorSets: the storage did not answer within ${NO_ANSWER / 1000} s`),
      );
      new Promise<SetAnswer>((start) => start(run({ signal: abort.signal }))).then(resolve, reject).finally(cancel);
    });
    if (isObject(answer) && 'refused' in answer) {
      if (isShownText(answer.refused)) {
        throw new SetProblem(answer.refused);
      }
      throw new TypeError('indicatorSets: the storage has to refuse with { refused: { text } }');
    }
    return readRow(answer);
  }

  private shownOf(cause: unknown): ShownText {
    if (cause instanceof SetProblem) {
      return cause.shown;
    }
    this.report(cause);
    return { text: texts.silent };
  }

  private tell(): void {
    for (const listener of [...this.listeners]) {
      if (this.listeners.has(listener)) {
        listener();
      }
    }
  }
}
