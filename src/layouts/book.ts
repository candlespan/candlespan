import { sameJson } from '../json.ts';
import { layoutTogether } from '../keeping/together.ts';
import { isObject } from '../tell-page.ts';
import { isForgotten, isLayout, withEarlier } from './rules.ts';
import type { EarlierLayout, LayoutRow, LayoutsHere, TextsHere } from './types.ts';

/** What is stored under an id. `value`: null for a layout that was removed. */
export interface Row {
  readonly id: string;
  readonly value: unknown;
  /** Its last change. */
  readonly at: number;
  /** The one of the storage that `value` comes from. Missing: the storage never had it. */
  readonly rev?: number;
  /** What the storage had with that number. Missing: the same as `value`. */
  readonly base?: unknown;
  /** What was sent, as long as nobody knows whether it has arrived. */
  readonly sent?: unknown;
  /** As in LayoutChange. */
  readonly keep?: true;
  /** It came to a browser that had none: what was there before there were layouts is not in it yet. */
  readonly isGiven?: true | undefined;
}

/** The id of the row with what belongs to the person. */
export const PERSON = 'person';

const [ROW, EARLIER] = ['row/', 'earlier/'];
/** The id of the layout in which that goes on what charts had before there were layouts. */
const BEFORE = 'before';
const NOTHING = { version: 1, settings: {} };
/** Something that nobody has sent yet, or whose answer was lost. */
const isUnsent = (row: Row) => 'sent' in row || (row.rev === undefined ? row.value !== null : 'base' in row);

const parsed = (text: string | null): unknown => {
  try {
    return text === null ? null : JSON.parse(text);
  } catch {
    return null;
  }
};

/** Keeps in the page what the browser does not take, and tries it again with each write. */
class Texts implements TextsHere {
  private readonly missing = new Map<string, string | null>();

  constructor(private readonly here: LayoutsHere['all']) {}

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
    if (this.missing.has(name)) return this.missing.get(name)!;
    try {
      return this.here.read(name);
    } catch {
      return null;
    }
  }

  write(name: string, text: string | null): void {
    this.missing.set(name, text);
    for (const [each, waiting] of this.missing) {
      try {
        this.here.write(each, waiting);
        this.missing.delete(each);
      } catch {}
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

  constructor(
    here: LayoutsHere['all'],
    private readonly now: () => number,
  ) {
    this.texts = new Texts(here);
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
    if (this.first !== null) return;
    this.waiting = id;
    this.storeFirst();
  }

  private storeFirst(): void {
    const id = this.waiting;
    if (id === null || !this.row(id) || this.texts.waits(ROW + id)) return;
    this.texts.write(BEFORE, id);
    this.waiting = null;
  }

  get hasLayouts(): boolean {
    return this.rows.some(({ id }) => id !== PERSON);
  }

  row(id: string): Row | null {
    const text = this.texts.read(ROW + id);
    if (text === null) return null;
    const known = this.read.get(id);
    if (known?.text === text) return known.row;
    const stored = parsed(text) as Partial<Row> | null;
    const row = isObject(stored) && 'value' in stored && Number.isFinite(stored.at) ? ({ ...stored, id } as Row) : null;
    this.read.set(id, { text, row });
    return row;
  }

  /** What is there now with what has changed from `before` to `mine`. */
  change(id: string, before: unknown, mine: unknown): unknown {
    const there = this.row(id);
    const value = layoutTogether(before, mine, there ? there.value : before);
    if (!there || !sameJson(value, there.value)) this.put(id, value);
    return value;
  }

  /** In place of what is there. `keep`: that one goes into the earlier ones in any case. */
  put(id: string, value: unknown, keep = false): void {
    const [at, there] = [this.now(), this.row(id)];
    const earlier = withEarlier(this.earlier(id), there, at, keep);
    if (earlier) this.texts.write(EARLIER + id, JSON.stringify(earlier));
    const { rev, sent } = there ?? {};
    const base = there && 'base' in there ? there.base : there?.value;
    this.write(id, {
      value,
      at,
      rev,
      sent,
      ...(rev !== undefined && !sameJson(base, value) && { base }),
      ...((keep || there?.keep) && { keep: true }),
    });
    for (const row of this.rows) if (isForgotten(row, at)) this.forget(row.id);
  }

  /** The newest first. */
  earlier(id: string): readonly EarlierLayout[] {
    const all = parsed(this.texts.read(EARLIER + id));
    return Array.isArray(all) ? all.filter((each) => Number.isFinite(each?.at) && isLayout(each.value)) : [];
  }

  /**
   * What belongs to the person since before there were layouts, once there is one. For what both have the storage counts.
   * False: it is in there already.
   */
  addBefore(value: unknown): boolean {
    const there = this.row(PERSON);
    const isNew = there ? !!there.isGiven : this.hasLayouts;
    if (isNew) this.put(PERSON, there ? layoutTogether(NOTHING, there.value, value) : value);
    return isNew;
  }

  // What a storage outside of this browser has.

  get unsent(): readonly Row[] {
    return this.rows.filter(isUnsent);
  }

  /** It is on its way as it is now. */
  sending(row: Row): void {
    this.write(row.id, { ...row, sent: row.value });
  }

  /** What the storage has. Changes that it does not have yet stay, and are unsent. */
  take({ id, rev, value, at }: LayoutRow): void {
    const there = this.row(id);
    if (!there) {
      if (value !== null) this.write(id, { value, at, rev, ...(id === PERSON && { isGiven: true }) });
      return;
    }
    const hasSent = 'sent' in there;
    if (there.rev === rev && !hasSent) return;
    const hasArrived = hasSent && sameJson(there.sent, value);
    const base = hasArrived ? value : there.rev === undefined ? there.sent : 'base' in there ? there.base : there.value;
    // Only this id is the same in every browser. For what both have the storage counts, or a phone from last year would bring back its time zone.
    const isOfOthers = id === PERSON && there.rev === undefined && !hasArrived;
    const now = isOfOthers ? layoutTogether(NOTHING, value, there.value) : layoutTogether(base, there.value, value);
    const isSame = sameJson(now, value);
    this.write(id, {
      value: now,
      rev,
      at: isSame ? at : there.at,
      isGiven: there.isGiven,
      ...(!isSame && { base: value, ...(there.keep && { keep: true }) }),
    });
  }

  /** All that the storage has. What it once had and has no more is sent again: better a deleted layout comes back than one is lost. */
  takeAll(rows: readonly LayoutRow[]): void {
    const ids = new Set(rows.map(({ id }) => id));
    for (const { id, value, at, rev, isGiven } of this.rows) {
      if (rev === undefined || ids.has(id)) continue;
      if (value === null) this.forget(id);
      else this.write(id, { value, at, isGiven });
    }
    for (const row of rows) this.take(row);
  }

  private write(
    id: string,
    { id: _, ...row }: Omit<Row, 'id' | 'rev'> & { readonly id?: string; readonly rev?: number | undefined },
  ): void {
    this.texts.write(ROW + id, JSON.stringify(row));
    this.storeFirst();
  }

  private forget(id: string): void {
    for (const name of [ROW + id, EARLIER + id]) this.texts.write(name, null);
  }
}
