import { sameJson } from '../json.ts';
import { layoutTogether, withoutKept } from '../keeping/together.ts';
import { isObject } from '../tell-page.ts';
import { isTime } from '../time/is-time.ts';
import { asSent, baseOf, isUnsent, LIGHTER, PERSON, rowsTogether, sentOf, type Row } from './row.ts';
import { earlierTogether, isForgotten, isLayout, isNewer, withEarlier } from './rules.ts';
import type { EarlierLayout, LayoutRow, LayoutsHere, TextsHere } from './types.ts';

const [ROW, EARLIER] = ['row/', 'earlier/'];
/** The id of the layout in which that goes on what charts had before there were layouts. */
const BEFORE = 'before';
const NOTHING = { version: 1, settings: {} };

type ToStore = Omit<Row, 'id' | 'rev'> & { readonly id?: string; readonly rev?: number | undefined };
/**
 * The id is in the name already. What `settled` makes with 0 as the number has its time as `on`, and no number: so a row without one can get it in
 * a full browser, where it finds no room if it gets longer. A change stays as a tab of an older version can read it, which would lose it otherwise.
 */
const textOf = ({ id: _, ...row }: ToStore) => {
  const { at, rev, ...rest } = row;
  return JSON.stringify(rev === 0 && !isUnsent(row) ? { ...rest, on: at } : { ...rest, at, rev });
};

function rowIn(id: string, text: string | null): Row | null {
  const stored = parsed(text) as Partial<Row> | null;
  return isObject(stored) && 'value' in stored && isTime(stored.at) ? ({ ...stored, id } as Row) : null;
}

function earlierIn(text: string | null): readonly EarlierLayout[] {
  const all = parsed(text);
  return Array.isArray(all) ? all.filter((each) => isTime(each?.at) && isLayout(each.value)) : [];
}

function textsTogether(name: string, before: string | null, mine: string | null, theirs: string | null) {
  // What was forgotten here and is something else by now is in use again.
  if (mine === null || theirs === null) {
    return theirs ?? mine;
  }
  if (name.startsWith(EARLIER)) {
    return JSON.stringify(earlierTogether(earlierIn(mine), earlierIn(theirs)));
  }
  if (!name.startsWith(ROW)) {
    return theirs;
  }
  const id = name.slice(ROW.length);
  const [here, there] = [rowIn(id, mine), rowIn(id, theirs)];
  return here && there ? textOf(rowsTogether(rowIn(id, before), here, there)) : mine;
}

/** Each gives the text without something that a row can do without, or the same text. */
const lighterTexts = LIGHTER.map((lighter) => (name: string, text: string) => {
  // Most rows have nothing of it, and are not worth to be read.
  const row = name.startsWith(ROW) && text.includes('"sent') ? rowIn(name.slice(ROW.length), text) : null;
  const less = row && lighter(row);
  return less === row ? text : textOf(less!);
});

/** As `textOf` had it. */
const withNumber = (stored: unknown) => {
  if (!isObject<{ on?: number }>(stored) || !('on' in stored)) {
    return stored;
  }
  const { on, ...row } = stored;
  return { ...row, at: on, rev: 0 };
};

const parsed = (text: string | null): unknown => {
  try {
    return text === null ? null : withNumber(JSON.parse(text));
  } catch {
    return null;
  }
};

/**
 * An old row of a full browser, when the storage has something later that finds no room. It must not count over that after a reload, so it is no
 * change any more. One that the storage has never answered gets 0 as its number, which is before all that the storage gives.
 */
function settled(id: string, text: string): string {
  const row = rowIn(id, text);
  if (!row || !isUnsent(row)) {
    return text;
  }
  const { value, at, rev = 0, isGiven } = row;
  return textOf({ value, at, rev, isGiven });
}

/** Keeps in the page what the browser does not take, and tries it again with each write. */
class Texts implements TextsHere {
  /** `base`: what was stored when `text` was made. */
  private readonly missing = new Map<string, { readonly text: string | null; readonly base: string | null }>();

  constructor(
    private readonly here: LayoutsHere['all'],
    /** What waits, with what another tab has stored since `base`. */
    private readonly together: (
      name: string,
      base: string | null,
      mine: string | null,
      theirs: string | null,
    ) => string | null,
  ) {}

  get hasMissing(): boolean {
    return this.missing.size > 0;
  }

  waits(name: string): boolean {
    return this.missing.has(name);
  }

  names(): string[] {
    let stored: readonly string[] = [];
    try {
      stored = this.here.names();
    } catch {}
    return [...new Set([...stored, ...this.missing.keys()])];
  }

  read(name: string): string | null {
    const waiting = this.missing.get(name);
    const stored = this.stored(name, waiting?.base);
    if (!waiting || stored === waiting.base) {
      return waiting ? waiting.text : stored;
    }
    const text = this.together(name, waiting.base, waiting.text, stored);
    this.missing.set(name, { text, base: stored });
    return text;
  }

  /** `text` is made from what `read` gives now. */
  write(name: string, text: string | null): void {
    this.missing.set(name, { text, base: this.stored(name) });
    // Rows first: an earlier version must not take the room of a change.
    const isRow = (each: string) => each.startsWith(ROW);
    for (const each of [...this.missing.keys()].sort((a, b) => Number(isRow(b)) - Number(isRow(a)))) {
      if (this.store(each, this.read(each))) {
        this.missing.delete(each);
      }
    }
  }

  /** Puts something smaller below a text that waits for room. */
  putBelow(name: string, smaller: (stored: string) => string): void {
    const waiting = this.missing.get(name);
    const stored = this.stored(name);
    if (!waiting || stored === null) {
      return;
    }
    const text = smaller(stored);
    if (text !== stored && this.takes(name, text)) {
      this.missing.set(name, { text: waiting.text, base: text });
    }
  }

  /** In a full browser all rows give up what they can do without, the largest part first, until there is room. False: also then there is none. */
  private store(name: string, text: string | null): boolean {
    if (this.takes(name, text)) {
      return true;
    }
    if (text === null) {
      return false;
    }
    let own = text;
    for (const lighter of lighterTexts) {
      const parts = this.names().flatMap((each) => {
        const now = each === name ? own : this.stored(each);
        const less = now && lighter(each, now);
        return now && less && less !== now ? [{ each, less, gain: now.length - less.length }] : [];
      });
      for (const { each, less } of parts.sort((a, b) => b.gain - a.gain)) {
        if (each === name) {
          own = less;
        } else if (!this.takes(each, less)) {
          return false;
        }
        if (this.takes(name, own)) {
          return true;
        }
      }
    }
    return false;
  }

  private takes(name: string, text: string | null): boolean {
    try {
      this.here.write(name, text);
      return true;
    } catch {
      return false;
    }
  }

  /** `otherwise`: for a browser that does not say. */
  private stored(name: string, otherwise: string | null = null): string | null {
    try {
      return this.here.read(name);
    } catch {
      return otherwise;
    }
  }
}

/** The layouts of a trader as they are stored now. Two tabs that change one are put together here. */
export class LayoutBook {
  private readonly texts: Texts;
  /** Read once for each text. */
  private readonly read = new Map<string, { readonly text: string; readonly row: Row | null }>();
  /** The first layout, as long as the browser has not taken it. Without it nothing else would have what the charts had before. */
  private waiting: string | null = null;
  /** What was changed here and not stored, because a newer version of the page has stored it. */
  private readonly notStored = new Set<string>();

  constructor(
    here: LayoutsHere['all'],
    private readonly now: () => number,
  ) {
    this.texts = new Texts(here, (name, base, mine, theirs) => {
      const id = name.startsWith(ROW) ? name.slice(ROW.length) : '';
      const [ours, there] = [mine, theirs].map((text) => id && rowIn(id, text));
      if (!ours || !there || !(isNewer(ours.value) || isNewer(there.value))) {
        return textsTogether(name, base, mine, theirs);
      }
      if (!isNewer(ours.value)) {
        this.notStored.add(id);
      }
      return theirs;
    });
  }

  get isLost(): boolean {
    return this.texts.hasMissing;
  }

  get rows(): readonly Row[] {
    return this.texts.names().flatMap((name) => (name.startsWith(ROW) ? (this.row(name.slice(ROW.length)) ?? []) : []));
  }

  /** The layout in which that goes on what charts had before there were layouts. Null: no layout yet, or nobody knows. */
  get first(): string | null {
    return this.waiting ?? this.texts.read(BEFORE);
  }

  setFirst(id: string): void {
    if (this.first !== null) {
      return;
    }
    this.waiting = id;
    this.storeFirst();
  }

  private storeFirst(): void {
    const id = this.waiting;
    if (id === null || !this.row(id) || this.texts.waits(ROW + id)) {
      return;
    }
    this.texts.write(BEFORE, id);
    this.waiting = null;
  }

  get hasLayouts(): boolean {
    return this.rows.some(({ id }) => id !== PERSON);
  }

  row(id: string): Row | null {
    const text = this.texts.read(ROW + id);
    if (text === null) {
      return null;
    }
    const known = this.read.get(id);
    if (known?.text === text) {
      return known.row;
    }
    const row = rowIn(id, text);
    this.read.set(id, { text, row });
    return row;
  }

  /** A newer version of the page has stored it. */
  isNewer(id: string): boolean {
    return isNewer(this.row(id)?.value);
  }

  /** Something was changed here that is only on this page, because of that. Also when that one was removed since: the change stays on the screen. */
  isBlocked(id: string): boolean {
    return this.notStored.has(id) && !this.isReadable(id);
  }

  /** The page shows what is stored. What could not be stored is gone from the screen where this page can read it again. */
  shown(): void {
    for (const id of this.notStored) {
      if (this.isReadable(id)) {
        this.notStored.delete(id);
      }
    }
  }

  private isReadable(id: string): boolean {
    const value = this.row(id)?.value;
    return !!value && !isNewer(value);
  }

  /** What is there now with what has changed from `before` to `mine`. One of a newer version stays, and `mine` counts on this page. */
  change(id: string, before: unknown, mine: unknown): unknown {
    const there = this.row(id);
    if (isNewer(there?.value)) {
      this.notStored.add(id);
      return mine;
    }
    const value = layoutTogether(before, mine, there ? there.value : before);
    if (!there || !sameJson(value, there.value)) {
      this.put(id, value);
    }
    return value;
  }

  /** In place of what is there. `keep`: that one goes into the earlier ones in any case. */
  put(id: string, value: unknown, keep = false): void {
    const [at, there] = [this.now(), this.row(id)];
    const earlier = withEarlier(this.earlier(id), there, at, keep);
    this.notStored.delete(id);
    const { rev } = there ?? {};
    const base = there && baseOf(there);
    this.write(id, {
      value,
      at,
      rev,
      ...(there && asSent(sentOf(there))),
      ...(rev !== undefined && !sameJson(base, value) && { base }),
      ...((keep || there?.keep) && { keep: true }),
    });
    // After the change, which needs the room more.
    if (earlier) {
      this.texts.write(EARLIER + id, JSON.stringify(earlier));
    }
    for (const row of this.rows) {
      if (isForgotten(row, at)) {
        this.forget(row.id);
      }
    }
  }

  /** The newest first. */
  earlier(id: string): readonly EarlierLayout[] {
    return earlierIn(this.texts.read(EARLIER + id));
  }

  /**
   * What belongs to the person since before there were layouts, once there is one. For what both have the storage counts.
   * False: it is in there already.
   */
  addBefore(value: unknown): boolean {
    const there = this.row(PERSON);
    const isNew = there ? !!there.isGiven && !isNewer(there.value) : this.hasLayouts;
    if (isNew) {
      this.put(PERSON, there ? layoutTogether(NOTHING, there.value, value) : value);
    }
    return isNew;
  }

  // What a storage outside of this browser has.

  get unsent(): readonly Row[] {
    return this.rows.filter(isUnsent);
  }

  /** It is on its way as it is now. Gives what its answer belongs to. `isRepeat`: the same was sent before, and has no answer yet. */
  sending(row: Row): Row & { readonly isRepeat: boolean } {
    const sent = sentOf(row);
    this.write(row.id, { ...row, ...asSent([...sent, row.value]) });
    return { ...row, sent: row.value, isRepeat: sent.some((each) => sameJson(each, row.value)) };
  }

  /** The storage has not taken it, so it is none of those that can have arrived. But the same one from another tab, or from before, can have. */
  refuse({ id, value, isRepeat }: ReturnType<LayoutBook['sending']>): void {
    const there = this.row(id);
    if (!there || isRepeat) {
      return;
    }
    const { sent: _, sentBefore: __, ...row } = there;
    this.write(id, { ...row, ...asSent(sentOf(there).filter((each) => !sameJson(each, value))) });
  }

  /**
   * What the storage has. Changes that it does not have yet stay, and are unsent. `asked`: the row when the storage was asked, with what was
   * sent then. By now another tab can have sent something else, or have a later answer. True: one of the two is of a newer version, so
   * nobody here can put them together, and what is here stays and waits for a page that can.
   */
  take({ id, rev, value, at }: LayoutRow, asked: Row | null): boolean {
    const there = this.row(id);
    // A lower number counts too, as after a backup, but only if nobody has heard of the storage since. If somebody has, and has a lower one
    // than there was when this was asked, then this is of the time before the backup came back.
    const [now, then] = [there?.rev, asked?.rev];
    if (now !== then && !(there && rev > (now ?? 0) && (now ?? 0) >= (then ?? 0))) {
      return false;
    }
    if (!there) {
      if (value !== null) {
        this.write(id, { value, at, rev, ...(id === PERSON && { isGiven: true }) });
      }
      return false;
    }
    // It says nothing about what was sent after it was asked.
    if (there.rev === rev && !(asked && 'sent' in asked && sameJson(asked.sent, there.sent))) {
      return false;
    }
    if (isNewer(value) || isNewer(there.value)) {
      const isChanged = there.value !== null && (there.rev === undefined || !sameJson(baseOf(there), there.value));
      if (isChanged && !sameJson(there.value, value)) {
        return true;
      }
      this.write(id, { value, at, rev, isGiven: there.isGiven });
      return false;
    }
    // The oldest first: what was sent before this was asked, and then what has been since.
    const sent = [...(asked ? sentOf(asked) : []), ...sentOf(there)];
    const hasArrived = sent.some((each) => sameJson(each, value));
    // One whose changes are all there has arrived, also when another browser has put something beside them since. Only what is something else by now
    // was changed after that. For a layout that was removed nothing says so.
    const from = there.rev === undefined ? NOTHING : baseOf(there);
    // Unless one is what the storage has: then the very next number belongs to a request of another browser, so none of here has arrived.
    const isNext = there.rev !== undefined && rev === there.rev + 1;
    const within = (isNext ? [] : sent).flatMap((each) => {
      const before = withoutKept(from, each, value);
      return each !== null && sameJson(layoutTogether(before, each, value), value) ? { each, before } : [];
    });
    const base = hasArrived
      ? value
      : there.rev === undefined && !within.length
        ? sent[0]
        : within.reduce((known, { each, before }) => layoutTogether(before, each, known), from);
    // Only this id is the same in every browser. For what both have the storage counts, or a phone from last year would bring back its time zone.
    const isOfOthers = id === PERSON && there.rev === undefined && !hasArrived;
    // Then, if something that was sent is there beside what another browser has put there, only the changes after it are of here, and for those
    // that were sent too the storage counts again.
    const together = !isOfOthers
      ? layoutTogether(base, there.value, value)
      : within.length
        ? layoutTogether(sent.at(-1), there.value, layoutTogether(within.at(-1)!.each, value, sent.at(-1)))
        : layoutTogether(NOTHING, value, there.value);
    const isSame = sameJson(together, value);
    this.write(id, {
      value: together,
      rev,
      at: isSame ? at : there.at,
      isGiven: there.isGiven,
      ...(!isSame && { base: value, ...(there.keep && { keep: true }) }),
    });
    return false;
  }

  /** All that the storage has. `before`: the rows when it was asked. What it once had and has no more is sent again: better a deleted layout comes back than one is lost. */
  takeAll(rows: readonly LayoutRow[], before: readonly Row[]): void {
    const asked = new Map(before.map((row) => [row.id, row]));
    const ids = new Set(rows.map(({ id }) => id));
    for (const { id, value, at, rev, isGiven } of this.rows) {
      if (rev === undefined || ids.has(id) || rev !== asked.get(id)?.rev) {
        continue;
      }
      if (value === null) {
        this.forget(id);
      } else {
        this.write(id, { value, at, isGiven });
      }
    }
    for (const row of rows) {
      this.take(row, asked.get(row.id) ?? null);
    }
  }

  private write(id: string, row: ToStore): void {
    this.texts.write(ROW + id, textOf(row));
    if (!isUnsent(row)) {
      this.texts.putBelow(ROW + id, (stored) => settled(id, stored));
    }
    this.storeFirst();
  }

  private forget(id: string): void {
    for (const name of [ROW + id, EARLIER + id]) {
      this.texts.write(name, null);
    }
  }
}
