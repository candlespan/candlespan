import type { Home } from './settings-types.ts';

/** Where a list of a trader is stored. */
export interface UndoStore<Entry> {
  readonly now: readonly Entry[];
  readonly from: 'page' | Home;
  /** Another number: this is the list of another layout, also when it looks the same. */
  readonly opened: number;
}

export interface UndoList<Item, Entry> {
  readonly entries: readonly Item[];
  remove(key: string): void;
  /** Undefined: the one of the page again. */
  put(entries: readonly Entry[] | undefined, home?: Home): void;
  /** `isNews`: the stored list is another one, and not only what can be shown of it. */
  watch(listener: (isNews: boolean) => void): unknown;
}

/** `More`: what else than a removal and a reset its list can take back. */
export interface Undo<Item, More extends object = never> {
  /** What `undo` takes back. */
  readonly last: { readonly is: 'removed'; readonly item: Item } | { readonly is: 'reset' } | More | null;
  /** Whether the list is another one than that of the page. */
  readonly canReset: boolean;
  remove(key: string): void;
  reset(): void;
  undo(): void;
}

export interface UndoOfLists<Item, More extends object, Entry> extends Undo<Item, More> {
  /** A whole other list, for the layout. `isStored`: whoever takes it back has chosen the list of before, also if that was the one of the page. */
  put(entries: readonly Entry[], what: More, isStored?: boolean): void;
  /** `run` changes the list, and that can be taken back. */
  step(what: More, run: () => void): void;
  /** From now on there is nothing to take back. */
  forget(): void;
}

interface Step<Item, More extends object, Entry> {
  readonly what: NonNullable<Undo<Item, More>['last']>;
  /** The list of before, and where it was stored. Undefined: the layout had none. */
  readonly entries: readonly Entry[] | undefined;
  readonly home: Home;
  /** Of which layout. Another module can hear of the next one before this list does. */
  readonly opened: number;
}

/**
 * One step back, after a removal or a reset, until the next change of the list, whoever makes it: later it would put an old
 * list over a newer one. It has to watch the list before anything that runs code of the page.
 */
export function createUndo<Item extends { readonly key: string }, Entry, More extends object = never>(
  list: UndoList<Item, Entry>,
  store: UndoStore<Entry>,
): UndoOfLists<Item, More, Entry> {
  type Own = Step<Item, More, Entry>;
  let last: Own | null = null;
  let coming: Own | null = null; // of the change that is being made
  list.watch((isNews) => {
    if (!isNews) {
      return;
    }
    last = coming;
    coming = null;
  });
  // A list of the page comes back as one that the trader has chosen.
  const listNow = (): Pick<Own, 'entries' | 'home'> => ({
    entries: store.now,
    home: store.from === 'page' ? 'layout' : store.from,
  });
  const change = (what: Own['what'], run: () => void, before = listNow()) => {
    coming = { what, ...before, opened: store.opened };
    try {
      run();
    } finally {
      coming = null;
    }
  };
  return {
    get last() {
      return last && last.what;
    },
    get canReset() {
      return store.from !== 'page';
    },
    remove(key) {
      const item = list.entries.find((each) => each.key === key);
      if (item) {
        change({ is: 'removed', item }, () => list.remove(key));
      }
    },
    reset() {
      if (this.canReset) {
        change({ is: 'reset' }, () => list.put(undefined));
      }
    },
    put(entries, what, isStored) {
      // What the page or the person has is still there, below the one of the layout.
      change(what, () => list.put(entries, 'layout'), {
        entries: isStored || store.from === 'layout' ? store.now : undefined,
        home: 'layout',
      });
    },
    step: (what, run) => change(what, run),
    forget: () => void (last = null),
    undo() {
      if (last?.opened === store.opened) {
        list.put(last.entries, last.home);
      }
    },
  };
}
