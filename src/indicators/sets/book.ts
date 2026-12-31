import { plain, sameJson } from '../../json.ts';
import { hasId, textIn } from '../../keyed.ts';
import type { ShownText } from '../../text.ts';
import { isObject } from '../../tell-page.ts';
import type { SavedSet, SetBook, SetEntry, SetRow } from './stored.ts';
import { texts } from './texts.ts';

export const EMPTY: SetBook = Object.freeze({ version: 1, sets: Object.freeze([]), defaultId: null });

/** Something that the trader has to know. Its message is English, for the page. */
export class SetProblem extends Error {
  readonly shown: ShownText;
  constructor(shown: ShownText) {
    super(shown.text);
    this.shown = shown;
  }
}

/** Another book, or a `SetProblem`. Can run again on a newer book, so it looks for all that it needs. */
export type Edit = (book: SetBook) => SetBook;

const isInput = (value: unknown) => typeof value === 'string' || typeof value === 'boolean' || Number.isFinite(value);
const isEntry = (entry: unknown) => {
  const { inputs = {} } = (entry ?? {}) as { inputs?: unknown };
  return hasId(entry) && isObject(inputs) && Object.values(inputs).every(isInput);
};
const isSet = (set: unknown) => {
  const { active } = (set ?? {}) as { active?: unknown };
  return (
    textIn(set, 'id') !== '' &&
    textIn(set, 'name') !== '' &&
    Array.isArray(active) &&
    active.length > 0 &&
    active.every(isEntry)
  );
};

/** What a storage has answered, frozen. A page and an older version can have written anything, and nothing of it is thrown away in silence. */
export function readRow(answer: unknown): SetRow {
  const { rev, at, value } = (isObject(answer) ? plain(answer) : {}) as Partial<SetRow>;
  if (!Number.isSafeInteger(rev) || rev! < 0 || !Number.isFinite(at) || !isObject(value)) {
    throw new SetProblem({ text: texts.unreadable });
  }
  if (Number(value.version) > 1) {
    throw new SetProblem({ text: texts.newer });
  }
  const { version, sets, defaultId } = value;
  const isBook =
    version === 1 && Array.isArray(sets) && sets.every(isSet) && new Set(sets.map(({ id }) => id)).size === sets.length;
  if (!isBook || (defaultId !== null && typeof defaultId !== 'string')) {
    throw new SetProblem({ text: texts.unreadable });
  }
  return { id: 'sets', rev: rev!, at: at!, value };
}

/** Whether `there` has what somebody has made of `before`, whatever else has changed in it. */
export function hasChange(there: SetBook, before: SetBook, made: SetBook): boolean {
  const same = (id: string, a: SetBook, b: SetBook) =>
    sameJson(
      a.sets.find((set) => set.id === id),
      b.sets.find((set) => set.id === id),
    );
  return (
    [...before.sets, ...made.sets].every(({ id }) => same(id, before, made) || same(id, there, made)) &&
    (before.defaultId === made.defaultId || there.defaultId === made.defaultId)
  );
}

const alike = (name: string) => name.toLowerCase();

function nameFor(book: SetBook, wanted: string, own?: string): string {
  const name = String(wanted).trim().normalize('NFC');
  if (!name) {
    throw new SetProblem({ text: texts.noName });
  }
  if (book.sets.some((each) => each.id !== own && alike(each.name) === alike(name))) {
    throw new SetProblem({ text: texts.sameName });
  }
  return name;
}

/** `seen`: the set as the trader has seen it. Another one is there now if somebody else has changed it. */
function needSame(book: SetBook, seen: SavedSet): void {
  const there = book.sets.find(({ id }) => id === seen.id);
  if (!there || !sameJson(there, seen)) {
    throw new SetProblem({ text: texts.gone });
  }
}

const withSet = (book: SetBook, id: string, change: (set: SavedSet) => SavedSet): SetBook => ({
  ...book,
  sets: book.sets.map((set) => (set.id === id ? change(set) : set)),
});

export const added =
  (id: string, name: string, active: readonly SetEntry[]): Edit =>
  (book) => ({ ...book, sets: [...book.sets, { id, name: nameFor(book, name), active }] });

export const renamed =
  (seen: SavedSet, name: string): Edit =>
  (book) => {
    needSame(book, seen);
    return withSet(book, seen.id, (set) => ({ ...set, name: nameFor(book, name, set.id) }));
  };

export const replaced =
  (seen: SavedSet, active: readonly SetEntry[]): Edit =>
  (book) => {
    needSame(book, seen);
    return withSet(book, seen.id, (set) => ({ ...set, active }));
  };

/** With which one a new chart begins. Null: with the list of the page. `isMine`: one of the trader, which can be gone. */
export const chosen =
  (id: string | null, isMine: boolean): Edit =>
  (book) => {
    if (isMine && !book.sets.some((set) => set.id === id)) {
      throw new SetProblem({ text: texts.gone });
    }
    return { ...book, defaultId: id };
  };

/** And no new chart begins with it any more. */
export const removed =
  (seen: SavedSet): Edit =>
  (book) => {
    needSame(book, seen);
    return {
      ...book,
      sets: book.sets.filter(({ id }) => id !== seen.id),
      defaultId: book.defaultId === seen.id ? null : book.defaultId,
    };
  };
