import type { Clock } from '../clock.ts';
import type { LaterIndicator } from '../indicators/later.ts';
import { because } from '../tell-page.ts';
import { translate } from '../text.ts';
import { shownNames } from './shown-names.ts';
import { checkedList, checkedScript, type Checked, type CheckedList } from './stored.ts';
import { texts } from './texts.ts';
import type { Program, ReadStorage, ScriptId, ScriptsState, StoredScript } from './types.ts';

/** Milliseconds for a list, as for an answer of a datafeed. */
const LIMIT = 60_000;

export type Listed = Pick<ScriptsState, 'status' | 'problem' | 'groups' | 'scripts'>;

const NOTHING = { groups: [], scripts: [] };

type Runnable = StoredScript & { readonly program: Program };

export interface LibraryAround {
  /** The same object for the same script, as long as its options are the same. */
  readonly studyOf: (script: Runnable, name: string) => LaterIndicator<ScriptId>;
  readonly title: () => string;
  readonly clock: Clock;
  readonly report: (error: unknown) => void;
  /** `list` is another object now. */
  readonly changed: () => void;
}

/** The list of scripts, and the groups of the menu made from it. */
export class Library {
  private readonly storage: ReadStorage;
  private readonly around: LibraryAround;
  private current: Listed = { ...NOTHING, status: 'loading' };
  private checked: readonly Checked[] = [];
  private request: AbortController | undefined;
  private unwatch: (() => void) | undefined;
  private isAsking = false;
  private isDestroyed = false;
  /** The flaws that were reported. Each has the `versionId` in it. */
  private readonly told = new Set<string>();

  constructor(storage: ReadStorage, around: LibraryAround) {
    this.storage = storage;
    this.around = around;
  }

  /** The same object until something changes. */
  get list(): Listed {
    return this.current;
  }

  /** The first call also begins to watch the storage. */
  load(): void {
    if (this.isDestroyed) {
      return;
    }
    const before = this.request;
    const request = (this.request = new AbortController());
    if (before) {
      before.abort();
    } else {
      this.watching(() => {
        this.unwatch = this.storage.watch?.(() => this.load());
        if (this.isDestroyed) {
          this.unwatch?.();
        }
      });
    }
    // Whoever hears of any of this can call `load` or `destroy`, and the state is no longer ours then.
    if (request.signal.aborted) {
      return;
    }
    if (this.current.status === 'failed') {
      this.set({ ...NOTHING, status: 'loading' });
    }
    if (!request.signal.aborted) {
      void this.ask(request);
    }
  }

  /** This version is stored now. A list that is on its way was asked for before that, so it is asked for again. */
  put(script: StoredScript): void {
    const found = checkedScript(script);
    if ('flaw' in found) {
      return this.load();
    }
    const { id } = script;
    const isNew = !this.checked.some((each) => each.script.id === id);
    this.checked = isNew
      ? [...this.checked, found]
      : this.checked.map((each) => (each.script.id === id ? found : each));
    this.set({ ...this.current, groups: this.groups(), scripts: this.checked.map((each) => each.script) });
    if (this.isAsking) {
      this.load();
    }
  }

  /** It is stored no longer. */
  drop(id: ScriptId): void {
    this.checked = this.checked.filter(({ script }) => script.id !== id);
    this.set({ ...this.current, groups: this.groups(), scripts: this.checked.map(({ script }) => script) });
    if (this.isAsking) {
      this.load();
    }
  }

  /** The groups again, with other studies or another title. */
  renew(): void {
    if (this.checked.length) {
      this.set({ ...this.current, groups: this.groups() });
    }
  }

  destroy(): void {
    if (this.isDestroyed) {
      return;
    }
    this.isDestroyed = true;
    this.request?.abort();
    this.watching(() => this.unwatch?.());
  }

  /** What the storage throws there does not hold up the list. */
  private watching(call: () => void): void {
    try {
      call();
    } catch (cause) {
      this.around.report(because('"watch" failed', cause));
    }
  }

  private async ask(request: AbortController): Promise<void> {
    const { signal } = request;
    this.isAsking = true;
    const stop = this.around.clock.after(LIMIT, () => {
      // First: whoever hears of the abort can load again.
      this.fail(new Error(`no answer within ${LIMIT / 1000} seconds`));
      request.abort();
    });
    signal.addEventListener('abort', stop);
    let list: CheckedList;
    try {
      list = checkedList(await this.storage.load(signal));
    } catch (cause) {
      if (signal.aborted) {
        return;
      }
      stop();
      this.isAsking = false;
      return this.fail(cause);
    }
    if (signal.aborted) {
      return;
    }
    stop();
    this.isAsking = false;
    this.take(list);
  }

  private take({ problem, checked, flaws }: CheckedList): void {
    if (checked) {
      this.checked = checked;
      this.set({ status: 'ready', problem, groups: this.groups(), scripts: checked.map(({ script }) => script) });
    } else if (this.current.status === 'ready') {
      this.fail(new Error(translate(undefined, problem!.text, problem!.values)));
    } else {
      this.set({ ...NOTHING, status: 'failed', problem });
    }
    for (const flaw of flaws) {
      if (this.told.has(flaw)) {
        continue;
      }
      this.told.add(flaw);
      this.around.report(new Error(flaw));
    }
  }

  /** The last list stays. */
  private fail(cause: unknown): void {
    if (this.current.status !== 'ready') {
      this.set({ ...NOTHING, status: 'failed' });
    }
    this.around.report(because('"load" failed', cause));
  }

  private set(list: Listed): void {
    this.current = list;
    this.around.changed();
  }

  private groups(): Listed['groups'] {
    // Those of the trader come first.
    const byAuthor = new Map<string | undefined, Checked[]>([[undefined, []]]);
    for (const each of this.checked) {
      const { author } = each.script;
      byAuthor.set(author, [...(byAuthor.get(author) ?? []), each]);
    }
    return [...byAuthor]
      .filter(([, scripts]) => scripts.length)
      .map(([author, scripts]) => {
        const names = shownNames(scripts.map(({ script }) => script));
        return {
          title: author === undefined ? { text: this.around.title() } : { text: texts.from, values: { author } },
          indicators: scripts.flatMap(({ script, unfinished }) =>
            unfinished ? [] : [this.around.studyOf(script as Runnable, names.get(script.id)!)],
          ),
          unfinished: scripts.flatMap(({ script: { id }, unfinished }) =>
            unfinished ? [{ id, name: names.get(id)!, note: unfinished }] : [],
          ),
        };
      });
  }
}
