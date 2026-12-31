import { sameJson } from '../json.ts';
import { newKey } from '../new-key.ts';
import type { Home } from '../module-types.ts';
import { isObject } from '../tell-page.ts';
import type { Datafeed } from '../types.ts';
import { COLORS, type ComparedItem, type ComparedSymbol, type Settings } from './options.ts';
import type { KeyedSymbol, SymbolStore } from './stored-list.ts';

export interface ListChart {
  /** That of the chart now. */
  datafeed(): Datafeed;
  canPaint(color: string): boolean;
  report(error: Error): void;
}

const NOT_NAMED = 'The datafeed of the chart is not in "datafeeds"';

/** What is wrong with the list. It is told once about each of these. */
interface Flaw {
  readonly about: readonly string[];
  readonly text: string;
}

const isPane = (pane: unknown): pane is 'main' | 'own' => pane === 'main' || pane === 'own';

/** Whether an item that somebody has kept is this one. In another layout its key can belong to something else. */
const isSame = (one: ComparedItem, other: ComparedItem) =>
  one.key === other.key && one.symbol === other.symbol && one.datafeed === other.datafeed;

/** Of two entries that are the same symbol in the same place only one is shown. */
const isTwin = (one: ComparedSymbol, other: ComparedSymbol) =>
  one.symbol === other.symbol && one.datafeed === other.datafeed && (one.pane ?? 'main') === (other.pane ?? 'main');

/**
 * What is compared on one chart. What does not fit throws and changes nothing. Every change goes into the store first, and
 * the chart shows what the store has then: the two cannot differ, and a list from another tab takes the same way.
 */
export class ComparedList {
  private settings: Settings;
  private readonly store: SymbolStore;
  private readonly chart: ListChart;
  private readonly listeners = new Set<(isNews: boolean) => void>();
  private readonly told = new Set<string>(); // what was reported
  private list: readonly ComparedItem[] = []; // replaced and never changed
  private shown: readonly KeyedSymbol[] | undefined; // what `list` was made from
  private own: string | undefined; // the last name that the datafeed of the chart had in `datafeeds`

  /** Nothing is on the chart before `show`. */
  constructor(settings: Settings, store: SymbolStore, chart: ListChart) {
    this.settings = settings;
    this.store = store;
    this.chart = chart;
  }

  /** Frozen, as its items, in the order in which they were added. */
  get items(): readonly ComparedItem[] {
    return this.list;
  }

  /** Brings the chart to what the store has. Also to be called when the chart has another datafeed. */
  show(): void {
    this.follow(false);
  }

  configure(settings: Settings): void {
    this.settings = settings;
    this.told.delete(NOT_NAMED);
    this.follow(true);
  }

  add(symbol: string, options: Omit<ComparedSymbol, 'symbol' | 'key' | 'hidden'> = {}): ComparedItem {
    if (typeof symbol !== 'string' || !symbol) {
      throw new TypeError('compare: a symbol must be a text');
    }
    const { datafeed: given, pane = 'main', color } = this.checked(options, ['datafeed', 'pane', 'color']);
    this.show();
    if (given !== undefined && !this.feedOf(given)) {
      throw new RangeError(`No datafeed has the name "${given}"`);
    }
    const datafeed = given ?? this.nameOfChart();
    const wanted: KeyedSymbol = { symbol, key: newKey(), ...(datafeed !== undefined && { datafeed }), pane };
    // As it is stored: one with a pane that nobody knows here only looks as if it were in the main one.
    const there = this.list.find((item) => isTwin(this.entryOf(item), wanted));
    if (there) {
      return there;
    }
    const loaded = this.list.filter(({ canLoad: available }) => available);
    const { max } = this.settings;
    if (loaded.length >= max) {
      throw new RangeError(`At most ${max} ${max === 1 ? 'symbol' : 'symbols'} can be compared`);
    }
    const flaws: Flaw[] = [];
    const entry = {
      ...wanted,
      color:
        color ??
        this.freeColor(
          loaded.map((item) => item.color),
          flaws,
        ),
    };
    this.put([...this.saved(), entry]);
    this.tellAll(flaws);
    // Whoever heard of it may have taken it out again.
    return this.list.find(({ key }) => key === entry.key) ?? Object.freeze({ ...entry, canLoad: true });
  }

  change(changed: ComparedItem, changes: Pick<ComparedSymbol, 'pane' | 'color' | 'hidden'>): void {
    const given = this.checked(changes, ['pane', 'color', 'hidden']);
    this.show();
    const { key, symbol } = changed;
    if (!this.list.some((each) => isSame(each, changed))) {
      throw new RangeError(`"${symbol}" is not compared any more`);
    }
    const news = Object.fromEntries(Object.entries(given).filter(([, value]) => value !== undefined));
    const entries = this.saved();
    const at = entries.findIndex((entry) => entry.key === key);
    const next: { -readonly [Name in keyof KeyedSymbol]: KeyedSymbol[Name] } = { ...entries[at]!, ...news };
    if (!next.hidden) {
      delete next.hidden;
    }
    if (sameJson(next, entries[at])) {
      return;
    }
    const isThere = entries.some((entry, i) => i !== at && isTwin(entry, next));
    this.put(entries.flatMap((entry, i) => (i !== at ? entry : isThere ? [] : next)));
  }

  remove(removed: ComparedItem): void {
    this.show();
    if (this.list.some((each) => isSame(each, removed))) {
      this.put(this.saved().filter(({ key }) => key !== removed.key));
    }
  }

  /** Stores a whole list, or takes it back, and shows what counts then. */
  put(entries: readonly KeyedSymbol[] | undefined, home?: Home): void {
    this.store.set(entries, home);
    // The store tells its listeners later if this comes out of one of them.
    this.show();
  }

  /** Copies of what is stored, each with its pane and its color. One that is not available is exactly as it was. */
  saved(): KeyedSymbol[] {
    return this.list.map((item) => {
      const entry = structuredClone(this.entryOf(item));
      return item.canLoad ? { ...entry, pane: item.pane, color: item.color } : entry;
    });
  }

  /** Why a symbol cannot be loaded from there, in English for the developer. Null: it can. */
  flawOf(symbol: string, datafeed: string | undefined): string | null {
    if (datafeed !== undefined) {
      return this.feedOf(datafeed)
        ? null
        : `"${symbol}" is from the datafeed "${datafeed}", and this page has none of that name`;
    }
    return this.isNaming() ? `"${symbol}" has no datafeed, and this page names its datafeeds` : null;
  }

  /** Called after every change of `items`. `isNews`: the stored list is another one, and not only what can be loaded of it. */
  watch(listener: (isNews: boolean) => void): () => void {
    this.listeners.add(listener);
    return () => void this.listeners.delete(listener);
  }

  private entryOf({ key }: ComparedItem): KeyedSymbol {
    return this.shown!.find((entry) => entry.key === key)!;
  }

  private checked<Given extends Omit<ComparedSymbol, 'symbol' | 'key'>>(given: Given, names: readonly string[]): Given {
    if (!isObject(given)) {
      throw new TypeError('compare: what a symbol has must be an object');
    }
    const unknown = Object.keys(given).find((name) => !names.includes(name));
    if (unknown !== undefined) {
      throw new TypeError(`compare: a symbol has no "${unknown}" that can be set here`);
    }
    const { pane, color, hidden } = given;
    if (pane !== undefined && !isPane(pane)) {
      throw new TypeError(`compare: "pane" must be "main" or "own", got "${String(pane)}"`);
    }
    if (color !== undefined && !this.canPaint(color)) {
      throw new TypeError(`compare: "color" must be a CSS color, got "${String(color)}"`);
    }
    if (hidden !== undefined && typeof hidden !== 'boolean') {
      throw new TypeError(`compare: "hidden" must be a boolean, got ${typeof hidden}`);
    }
    return given;
  }

  private follow(retry: boolean): void {
    this.noteName();
    const { now } = this.store;
    const isNews = now !== this.shown;
    if (!isNews && !retry) {
      return;
    }
    this.shown = now;
    const flaws: Flaw[] = [];
    const next = this.itemsOf(now, flaws);
    const isChanged = isNews || next.some((item, i) => item !== this.list[i]);
    this.list = next;
    if (isChanged) {
      for (const listener of [...this.listeners]) {
        listener(isNews);
      }
    }
    // Last: they run code of the page, which may change the list.
    this.tellAll(flaws);
  }

  private itemsOf(entries: readonly KeyedSymbol[], flaws: Flaw[]): readonly ComparedItem[] {
    const { max } = this.settings;
    const shown = entries.filter((entry, i) => entries.findIndex((other) => isTwin(entry, other)) === i);
    const known = shown.map((entry) => this.list.find((item) => isSame(item, entry as ComparedItem)));
    const flawAt = shown.map(({ symbol, datafeed, pane = 'main' }, i) => {
      if (!isPane(pane)) {
        return `"${symbol}" has an unknown pane: "${String(pane)}"`;
      }
      // What is loaded stays, whatever `datafeeds` and `max` say now.
      return known[i]?.canLoad ? null : this.flawOf(symbol, datafeed);
    });
    let room = max - known.filter((item, i) => item?.canLoad && flawAt[i] === null).length;
    const isLoaded = shown.map((_, i) => flawAt[i] === null && (known[i]?.canLoad || room-- > 0));
    for (const text of flawAt) {
      if (text) {
        flaws.push({ about: [text], text });
      }
    }
    const above = shown.filter((_, i) => !isLoaded[i] && flawAt[i] === null).map(({ key }) => key);
    flaws.push({
      about: above,
      text: `${above.length} of ${shown.length} saved symbols are not shown: at most ${max}`,
    });

    const colors = shown.map(({ symbol, color }, i) => {
      if (color !== undefined && this.canPaint(color)) {
        return color;
      }
      if (!isLoaded[i]) {
        return undefined;
      }
      const text = `"${symbol}" has a color that cannot be painted: "${String(color)}"`;
      if (color !== undefined) {
        flaws.push({ about: [text], text });
      }
      return known[i]?.color;
    });
    return Object.freeze(
      shown.map(({ symbol, key, datafeed, pane, hidden }, i) => {
        const available = isLoaded[i]!;
        if (available) {
          colors[i] ??= this.freeColor(
            colors.filter((_, at) => isLoaded[at]),
            flaws,
          );
        }
        const color = colors[i];
        const item = {
          symbol,
          key,
          ...(datafeed !== undefined && { datafeed }),
          pane: isPane(pane) ? pane : 'main',
          ...(color !== undefined && { color }),
          ...(hidden === true && { hidden }),
          canLoad: available,
        } as const;
        const before = known[i];
        return before && sameJson(before, item) ? before : Object.freeze(item);
      }),
    );
  }

  /** Of those that are used least the first one. */
  private freeColor(used: readonly (string | undefined)[], flaws: Flaw[]): string {
    const paintable = this.settings.colors.filter((color) => {
      if (this.canPaint(color)) {
        return true;
      }
      const text = `"colors" has one that cannot be painted: "${color}"`;
      flaws.push({ about: [text], text });
      return false;
    });
    const colors = paintable.length ? paintable : COLORS;
    const uses = colors.map((color) => used.filter((each) => each === color).length);
    return colors[uses.indexOf(Math.min(...uses))]!;
  }

  private canPaint(color: unknown): boolean {
    return typeof color === 'string' && this.chart.canPaint(color);
  }

  private isNaming(): boolean {
    return Object.keys(this.settings.datafeeds).length > 0;
  }

  private feedOf(name: string): Datafeed | undefined {
    const { datafeeds } = this.settings;
    return Object.hasOwn(datafeeds, name) ? datafeeds[name] : undefined;
  }

  /** Whether the datafeed of the chart has a name now. */
  private noteName(): boolean {
    const feed = this.chart.datafeed();
    const found = Object.entries(this.settings.datafeeds).find(([, each]) => each === feed);
    this.own = found?.[0] ?? this.own;
    return found !== undefined;
  }

  /** For a symbol that is added without one. A new login changes the datafeed of the chart and `datafeeds` in two calls. */
  private nameOfChart(): string | undefined {
    if (!this.isNaming()) {
      return undefined;
    }
    if (this.noteName()) {
      return this.own;
    }
    if (this.own === undefined || !this.feedOf(this.own)) {
      throw new RangeError(NOT_NAMED);
    }
    this.tellAll([{ about: [NOT_NAMED], text: NOT_NAMED }]);
    return this.own;
  }

  private tellAll(flaws: readonly Flaw[]): void {
    for (const { about, text } of flaws) {
      const news = about.filter((each) => !this.told.has(each));
      for (const each of news) {
        this.told.add(each);
      }
      if (news.length) {
        this.chart.report(new Error(text));
      }
    }
  }
}
