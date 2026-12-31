import { sameJson } from '../json.ts';
import { newKey } from '../new-key.ts';
import type { Home } from '../module-types.ts';
import { isObject } from '../tell-page.ts';
import type { Catalog, Found } from './catalog.ts';
import { checkInputs, english, type InputValues } from './define.ts';
import { fitInputs } from './fit-inputs.ts';
import type { ShownText } from './later.ts';
import { NONE, type AnyIndicator, type Denied } from './options.ts';
import type { IndicatorSource } from './source.ts';
import type { KeyedIndicator, ListStore } from './stored-list.ts';

/** An indicator that is on the chart. */
export interface ActiveItem {
  readonly key: string; // stays when the inputs change
  readonly entry: KeyedIndicator; // as it is stored
  readonly indicator: AnyIndicator;
  readonly inputs: InputValues;
  /** The list that has arrived later and has brought it, and that can bring another definition for it. */
  readonly source: IndicatorSource | null;
}

/** An entry that cannot be shown now. It keeps its place, and what was stored stays as it is. */
export interface WaitingItem {
  readonly key: string;
  readonly entry: KeyedIndicator;
  /** English, of its definition or as it was saved. Null: nobody knows it. */
  readonly name: string | null;
  readonly why: 'inputs' | 'denied' | Exclude<Found['is'], 'there'>;
  /** Why it is denied, or of its list: the reason, the note, or what it says about one that it does not have. */
  readonly says?: ShownText | undefined;
}

/** The lists that arrive later. */
type Sources = Pick<Catalog, 'find'>;

export type ListItem = ActiveItem | WaitingItem;

export const isWaiting = (item: ListItem): item is WaitingItem => 'why' in item;

/** Never throws, because this is for the message of an error. */
const written = (value: unknown) =>
  typeof value === 'string' ? `"${value}"` : isObject(value) ? 'an object' : String(value);

/** `base` with `inputs`. Throws why they do not fit, in English: the form of the trader checks before, on its own. */
function checked(indicator: AnyIndicator, inputs: InputValues, base: InputValues = {}): InputValues {
  const given: InputValues = { ...base, ...inputs };
  // The same as missing, unless nobody knows the name.
  for (const name of Object.keys(base)) {
    if (given[name] === undefined) {
      given[name] = base[name]!;
    }
  }
  const result = isObject(inputs) ? checkInputs(indicator, given, english) : { errors: { '': 'not an object' } };
  if ('values' in result) {
    return result.values;
  }
  throw refusal(indicator, given, result.errors);
}

const refusal = (
  { id }: AnyIndicator,
  given: Readonly<Record<string, unknown>>,
  errors: Readonly<Record<string, string>>,
) => {
  const reasons = Object.entries(errors).map(([name, reason]) =>
    name ? `${name}: ${written(given[name])} (${reason})` : reason,
  );
  return new RangeError(`"${id}" does not take these inputs: ${reasons.join(', ')}`);
};

/** Whether it would look and calculate the same. */
function isAlike(one: ListItem, other: ListItem): boolean {
  if (isWaiting(one) || isWaiting(other)) {
    return (
      isWaiting(one) &&
      isWaiting(other) &&
      one.why === other.why &&
      one.name === other.name &&
      sameJson(one.says, other.says)
    );
  }
  return one.indicator === other.indicator && one.source === other.source;
}

function waitingFor(entry: KeyedIndicator, found: Exclude<Found, { is: 'there' }>): WaitingItem {
  const saved = typeof entry.name === 'string' && entry.name ? entry.name : null;
  const says =
    found.is === 'unfinished'
      ? found.note
      : found.is === 'not loaded'
        ? found.reason
        : found.is === 'missing'
          ? found.says
          : null;
  return {
    key: entry.key,
    entry,
    name: found.is === 'unfinished' ? found.name : saved,
    why: found.is,
    ...(says && { says }),
  };
}

/**
 * What is stored of an indicator of a list that arrives later: only the inputs that were set, because the next version can
 * have other defaults, and the name, for its row while the list is on its way.
 */
function shortEntry(entry: KeyedIndicator, { name, inputs }: AnyIndicator, values: InputValues): KeyedIndicator {
  const set = Object.entries(values).filter(([input, value]) => value !== inputs[input]!.default);
  return { ...entry, inputs: Object.fromEntries(set), name };
}

/**
 * The indicators on one chart. What does not fit throws and changes nothing. Every change goes into the store first, and the
 * chart shows what the store has then: the two cannot differ, and a list from another tab takes the same way.
 */
export class ActiveList {
  private available: readonly AnyIndicator[];
  private denied: Denied;
  private readonly store: ListStore;
  private readonly sources: Sources;
  private readonly flawed: (at: number, why: Error, isShown: boolean) => void;
  private readonly told = new Set<string>(); // the keys that `flawed` has heard of, with the reason
  private readonly listeners = new Set<(isNews: boolean) => void>();
  private list: readonly ListItem[] = []; // replaced and never changed
  private left: readonly ActiveItem[] = []; // those of the list before: one that comes back keeps its definition
  private turns = 0; // of `follow`
  private shown: Pick<ListStore, 'now' | 'from' | 'opened'> | undefined; // what `list` was made from
  private isNews = false; // that nobody was told of yet

  /**
   * `flawed` hears once of each entry that waits, with its place, and not of one that waits for a list: that tells its page
   * itself. It also hears of a saved one that is shown without some of its inputs. Nothing is on the chart before `show`.
   */
  constructor(
    available: readonly AnyIndicator[],
    store: ListStore,
    flawed: (at: number, why: Error, isShown: boolean) => void = () => {},
    sources: Sources = { find: () => ({ is: 'unknown' }) },
    denied: Denied = NONE,
  ) {
    this.available = available;
    this.denied = denied;
    this.store = store;
    this.flawed = flawed;
    this.sources = sources;
  }

  /** What a saved entry would be on the chart now. It is not put there. */
  preview(entry: KeyedIndicator): ListItem {
    return this.itemOf(entry, undefined, false).item;
  }

  /** Those on the chart. */
  get items(): readonly ActiveItem[] {
    return this.list.filter((item) => !isWaiting(item)) as ActiveItem[];
  }

  /** All of them, in the order of the list. */
  get entries(): readonly ListItem[] {
    return this.list;
  }

  /** What `add` takes from now on. Those on the chart keep their definition unless they are denied, and what waits is tried again. */
  setAvailable(available: readonly AnyIndicator[], denied: Denied = this.denied): void {
    if (available === this.available && denied === this.denied) {
      return;
    }
    this.available = available;
    this.denied = denied;
    this.follow(true);
  }

  /** The lists that arrive later have changed. */
  refresh(): void {
    this.follow(true);
  }

  /** Inputs that are missing take their default. One of a list that is not there yet waits for it. */
  add(id: string, inputs?: InputValues): ListItem {
    const entry = this.entryOf(id, inputs);
    this.put([...this.store.now, entry]);
    return this.itemOf(entry, undefined).item;
  }

  /** What `add` would store, with a key of its own. Throws as that does. */
  entryOf(id: string, inputs: InputValues = {}): KeyedIndicator {
    if (this.denied[id]) {
      throw new RangeError(`Indicator "${id}" is denied: ${this.denied[id]}`);
    }
    const single = this.available.find((each) => each.id === id);
    const found = this.sources.find(id);
    const indicator = single ?? (found.is === 'there' ? found.definition : undefined);
    if (!indicator && found.is !== 'loading' && found.is !== 'not loaded') {
      throw new RangeError(`Unknown indicator: "${id}"`);
    }
    if (!isObject(inputs)) {
      throw new RangeError(`"${id}" does not take these inputs: not an object`);
    }
    let entry: KeyedIndicator = { id, key: newKey(), inputs };
    if (indicator) {
      const values = checked(indicator, inputs);
      entry = single ? { ...entry, inputs: values } : shortEntry(entry, indicator, values);
    }
    return entry;
  }

  /** Inputs that are missing stay as they are. Nobody hears of a change to the same values. */
  change(key: string, inputs: InputValues): void {
    const item = this.list.find((each) => each.key === key);
    if (!item) {
      throw new RangeError('This indicator is not on the chart any more');
    }
    if (isWaiting(item)) {
      throw new RangeError(`"${item.entry.id}" is not shown, so it cannot be changed`);
    }
    const values = checked(item.indicator, inputs, item.inputs);
    // `validate` is code of the page, which may have opened another layout.
    this.show();
    if (!this.list.includes(item)) {
      throw new RangeError(`"${item.entry.id}" was changed or removed while its inputs were checked`);
    }
    if (Object.keys(values).every((name) => values[name] === item.inputs[name])) {
      return;
    }
    const changed = (entry: KeyedIndicator) =>
      item.source ? shortEntry(entry, item.indicator, values) : { ...entry, inputs: values };
    this.put(this.store.now.map((entry) => (entry.key === key ? changed(entry) : entry)));
  }

  /** Hidden, it keeps its place and its row. */
  hide(key: string, isHidden: boolean): void {
    const entry = this.store.now.find((each) => each.key === key);
    if (!entry || Boolean(entry.hidden) === isHidden) {
      return;
    }
    const { hidden, ...shown } = entry;
    this.put(this.store.now.map((each) => (each !== entry ? each : isHidden ? { ...shown, hidden: true } : shown)));
  }

  remove(key: string): void {
    const left = this.store.now.filter((entry) => entry.key !== key);
    if (left.length < this.store.now.length) {
      this.put(left);
    }
  }

  /** Stores a whole list, or takes it back, and shows what counts then. */
  put(active: readonly KeyedIndicator[] | undefined, home?: Home): void {
    this.store.set(active, home);
    // The store tells its listeners later if this comes out of one of them.
    this.show();
  }

  /** Brings the chart to what the store has. */
  show(): void {
    this.follow(false);
  }

  /**
   * Called after every change. `isNews`: the stored list is another one, or stored elsewhere or in another layout, and not
   * only what can be shown of it.
   */
  watch(listener: (isNews: boolean) => void): () => void {
    this.listeners.add(listener);
    return () => void this.listeners.delete(listener);
  }

  private follow(retry: boolean): void {
    const { now, from, opened } = this.store;
    const isOther = now !== this.shown?.now || from !== this.shown.from || opened !== this.shown.opened;
    if (!isOther && !retry) {
      return;
    }
    this.isNews ||= isOther;
    this.shown = { now, from, opened };
    const turn = ++this.turns;
    const flaws: { at: number; told: string; why: Error; isShown: boolean }[] = [];
    const next = now.map((entry, at) => {
      const isIt = ({ key }: ListItem) => key === entry.key;
      const known = this.list.find(isIt) ?? this.left.find(isIt);
      const isSame = known && sameJson(known.entry, entry);
      // Its list can have changed since, also while it was off the chart.
      if (isSame && !(isWaiting(known) ? retry : known.source || this.denied[entry.id])) {
        return known;
      }
      const { item, flaw } = this.itemOf(entry, known);
      if (flaw) {
        flaws.push({ at, told: `${entry.key} ${flaw.message}`, why: flaw, isShown: !isWaiting(item) });
      }
      return isSame && isAlike(known, item) ? known : item;
    });
    // `validate` is code of the page. What it has changed is shown already, and this list is an old one.
    if (turn !== this.turns) {
      return retry ? this.follow(true) : undefined;
    }
    const news = flaws.filter(({ told }) => !this.told.has(told));
    for (const { told } of news) {
      this.told.add(told);
    }
    const { isNews } = this;
    this.isNews = false;
    const isChanged = isNews || next.some((item, i) => item !== this.list[i]);
    if (isNews) {
      this.left = this.items;
    }
    this.list = next;
    if (isChanged) {
      for (const listener of [...this.listeners]) {
        listener(isNews);
      }
    }
    // Last: they run code of the page, which may change the list.
    for (const { at, why, isShown } of news) {
      this.flawed(at, why, isShown);
    }
  }

  private itemOf(
    entry: KeyedIndicator,
    known: ListItem | undefined,
    isOfPage = this.store.from === 'page',
  ): { item: ListItem; flaw?: Error } {
    const { key, id } = entry;
    const own = known && !isWaiting(known) && known.entry.id === id ? known : undefined;
    const reason = this.denied[id];
    if (reason) {
      const found = this.sources.find(id);
      const { name = null } =
        this.available.find((each) => each.id === id) ??
        (found.is === 'there' ? found.definition : own?.indicator) ??
        entry;
      return { item: { key, entry, name, why: 'denied', says: { text: reason } } };
    }
    // `read` and `validate` are code of the page: one that throws costs only its own row.
    const broken = (name: string, cause: unknown) => ({
      item: { key, entry, name, why: 'inputs' as const },
      flaw: cause as Error,
    });
    const indicator = own ? (own.source ? undefined : own.indicator) : this.available.find((each) => each.id === id);
    if (!indicator) {
      const found = this.sources.find(id);
      const source = 'source' in found ? found.source : null;
      // What its list says now, and else the one that is on the chart: a list that fails takes nothing off it. One that has
      // left the chart does, also for another list: nobody would hear that it takes an indicator back.
      const later =
        found.is === 'there' ? found.definition : source && own?.source === source ? own.indicator : undefined;
      if (later) {
        try {
          return { item: { key, entry, indicator: later, inputs: fitInputs(later, entry.inputs).values, source } };
        } catch (cause) {
          return broken(later.name, cause);
        }
      }
      const item = waitingFor(entry, found as Exclude<Found, { is: 'there' }>);
      return found.is === 'unknown' ? { item, flaw: new RangeError(`Unknown indicator: "${id}"`) } : { item };
    }
    const { inputs = {} } = entry;
    try {
      // A mistake in the list of the page is one to repair. What a trader has saved outlives the next version of a definition.
      const { values, lost } = isOfPage
        ? { values: checked(indicator, inputs), lost: {} }
        : fitInputs(indicator, inputs);
      const item = { key, entry, indicator, inputs: values, source: null };
      return Object.keys(lost).length
        ? { item, flaw: refusal(indicator, isObject(inputs) ? { ...inputs } : {}, lost) }
        : { item };
    } catch (cause) {
      return broken(indicator.name, cause);
    }
  }
}
