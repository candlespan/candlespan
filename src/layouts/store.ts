import { systemClock, type Clock } from '../clock.ts';
import { sameJson } from '../json.ts';
import { placeIn } from '../keeping/place-in.ts';
import type { SavedChart, SavedModules } from '../module-apis.ts';
import { newKey } from '../new-key.ts';
import { isObject } from '../tell-page.ts';
import type { ChartState, Interval, LastView } from '../types.ts';
import { isTime } from '../time/is-time.ts';
import { LayoutBook } from './book.ts';
import { PERSON } from './row.ts';
import { isLayout, isNewer, isSymbol, NEWER } from './rules.ts';
import { LayoutSync } from './sync.ts';
import type {
  ChartWithLayouts,
  EarlierLayout,
  Json,
  JoinedChart,
  LayoutsHere,
  LayoutsState,
  LayoutStorage,
  LayoutStore,
  StoredChart,
  StoredLayout,
} from './types.ts';

const OPEN = 'open';
/** Milliseconds that a new device waits for the first answer. */
const FIRST = 2000;
/** What another tab has changed it sends itself, if nobody closes it. */
const AFTER_OTHER_TAB = 4000;

/** What `undo` puts back. `shown`: the same object as long as it can. */
interface Undo {
  readonly shown: NonNullable<LayoutsState['canUndo']>;
  readonly id: string;
  readonly value: StoredLayout;
  /** What stood there after the step. Null: the layout was removed. */
  readonly made: StoredLayout | null;
  readonly wasOpen: boolean;
}

const personOf = (settings: SavedModules | undefined) => ({ version: 1, settings: settings ?? {} });

export class Layouts implements LayoutStore {
  private readonly book: LayoutBook;
  private readonly charts = new Map<string, ChartWithLayouts>();
  private readonly listeners = new Set<() => void>();
  private readonly watching: (() => void)[] = [];
  private readonly sync: LayoutSync | undefined;
  /** Those that were open in this tab, the newest last. */
  private visited: string[] = [];
  private undoable: Undo | null = null;
  private openId: string | null;
  /** The open one as this tab has read it the last time. */
  private known: StoredLayout | null = null;
  /** What charts had before they were changed while nobody knew yet which layout there is. */
  private readonly early = new Map<string, SavedModules | undefined>();
  /** Charts that were here before there was a layout, with the first one, which was made from them. */
  private readonly first = new Map<string, string>();
  /** What `localSaved` has kept, read once for each chart when there is a layout. Until then an open tab of the old page can write it. */
  private readonly old = new Map<string, { readonly saved: SavedChart; readonly last: LastView | null }>();
  private readonly asking = new Set<() => void>();
  /** As the storage gave them. */
  private readonly given = new Map<string, readonly EarlierLayout[]>();
  private current: LayoutsState;

  constructor(
    private readonly here: LayoutsHere,
    private readonly onError: (error: unknown) => void,
    now: () => number = Date.now,
    private readonly storage?: LayoutStorage,
    private readonly clock: Clock = systemClock,
  ) {
    this.book = new LayoutBook(here.all, now);
    this.openId = this.found(this.readTab(OPEN)) ?? this.newest();
    this.known = this.layout(this.openId);
    if (storage) {
      this.sync = new LayoutSync(this.book, storage, clock, () => this.arrived(), onError);
    }
    this.current = this.made();
    this.watching.push(
      here.all.watch(() => {
        this.arrived();
        this.sync?.later(AFTER_OTHER_TAB);
      }),
    );
    try {
      if (storage?.watch) {
        this.watching.push(storage.watch(() => void this.sync!.load()));
      }
    } catch (error) {
      // The layouts are loaded and saved all the same.
      onError(error);
    }
    if (here.page) {
      this.watching.push(here.page.watch((isSeen) => (isSeen ? void this.sync?.load() : this.leave())));
    }
    void this.sync?.load();
  }

  async ready(): Promise<void> {
    if (this.openId || !this.sync) {
      return;
    }
    await new Promise<void>((resolve) => {
      const cancel = this.clock.after(FIRST, resolve);
      void this.sync!.run().then(() => {
        cancel();
        resolve();
      });
    });
  }

  async flush(): Promise<number> {
    this.useEarly();
    await this.sync?.run();
    // What is only on this page counts too, or a sign out would take it away.
    return new Set([...(this.sync ? this.book.unsent.map(({ id }) => id) : []), ...this.blocked]).size;
  }

  get state(): LayoutsState {
    return this.current;
  }

  get page(): Json | null {
    return this.known?.page ?? null;
  }

  watch(listener: () => void): () => void {
    // One of its own for each call, also of the same function.
    const own = () => {
      try {
        listener();
      } catch (error) {
        this.onError(error);
      }
    };
    this.listeners.add(own);
    own();
    return () => void this.listeners.delete(own);
  }

  last(chart: string): LastView | null {
    const place = this.placeOf(chart) ?? this.before(chart).last;
    const { always, charts = {} } = this.known ?? {};
    // As `show` does it. The chart is not there yet, so what is stored has to say whether it shares its symbol.
    const isOnItsOwn = Object.keys(charts).length > 1 && charts[chart]?.settings?.linked?.symbol === false;
    return place && isSymbol(always) && !isOnItsOwn ? { ...place, symbol: always } : place;
  }

  join(chart: string, to: ChartWithLayouts): JoinedChart {
    if (this.charts.has(chart)) {
      throw new Error(`layouts: two charts have the name "${chart}"`);
    }
    this.charts.set(chart, to);
    this.first.delete(chart);
    if (this.addBefore(chart)) {
      this.wrote();
    }
    return {
      saved: this.savedOf(chart),
      changed: (saved, before) => this.changed(chart, saved, before),
      isNew: (later) => this.isNew(chart, later),
      moved: (state) => this.moved(chart, state),
      leave: () => void this.charts.delete(chart),
    };
  }

  open(id: string): void {
    if (id === this.openId || !this.layout(id)) {
      return;
    }
    this.undoable = null;
    this.show(id);
    this.tell();
  }

  create(name: string, from: 'open' | 'page' = 'open'): string {
    const id = newKey();
    const page = this.known?.page;
    const value: StoredLayout = {
      version: 1,
      name,
      charts: from === 'open' ? { ...this.known?.charts, ...this.present() } : {},
      ...(page !== undefined && { page }),
    };
    this.undoable = null;
    // An empty one has nothing of what the charts had before, so that gets a layout of its own.
    if (from === 'page' && !this.openId && [...this.charts.keys()].some((chart) => this.before(chart).layout)) {
      this.begin();
    }
    this.isFirst(id);
    this.book.put(id, value);
    if (from === 'page') {
      this.show(id);
    } else {
      this.enter(id);
    }
    this.wrote();
    return id;
  }

  rename(id: string, name: string): void {
    this.edit(id, (layout) => ({ ...layout, name }));
  }

  setAlways(id: string, symbol: string | null): void {
    this.edit(id, ({ always: _, ...layout }) => (symbol === null ? layout : { ...layout, always: symbol }));
  }

  setPage(page: Json): void {
    this.useEarly(true);
    this.edit(this.openId!, (layout) => ({ ...layout, page }));
  }

  remove(id: string): void {
    const value = this.layout(id);
    if (!value) {
      return;
    }
    const wasOpen = id === this.openId;
    this.book.put(id, null);
    this.undoable = { shown: { is: 'removed', name: value.name }, id, value, made: null, wasOpen };
    if (wasOpen) {
      const next =
        [...this.visited].reverse().find((each) => this.layout(each)) ??
        this.made().layouts.find(({ isNewer }) => !isNewer)?.id;
      if (next) {
        this.show(next);
      } else {
        this.enter(null);
      }
    }
    this.wrote();
  }

  undo(): void {
    const last = this.undoable;
    if (!last) {
      return;
    }
    this.undoable = null;
    // What another device has changed since then stays. A removed one that somebody has gone on with is there already.
    const before = last.made ?? (this.layout(last.id) && last.value);
    this.book.change(last.id, before, last.value);
    if (last.wasOpen && this.layout(last.id)) {
      this.show(last.id);
    }
    this.wrote();
  }

  async earlier(id: string) {
    const { storage, sync } = this;
    if (!storage?.earlier || !sync) {
      return this.book.earlier(id);
    }
    try {
      const all = (await sync.ask((call) => storage.earlier!(id, call))).filter(
        (each) => isTime(each?.at) && isLayout(each.value),
      );
      this.given.set(id, all);
      return all;
    } catch (error) {
      // Those of this browser are better than none.
      this.onError(error);
      return this.book.earlier(id);
    }
  }

  goBack(id: string, at: number): void {
    const [now, then] = [
      this.layout(id),
      [...(this.given.get(id) ?? []), ...this.book.earlier(id)].find((each) => each.at === at),
    ];
    if (!now || !then) {
      return;
    }
    const wasOpen = id === this.openId;
    this.book.put(id, then.value, true);
    this.undoable = { shown: { is: 'went-back', name: now.name }, id, value: now, made: then.value, wasOpen };
    if (wasOpen) {
      this.show(id);
    }
    this.wrote();
  }

  destroy(): void {
    this.leave();
    for (const unwatch of this.watching) {
      unwatch();
    }
    this.sync?.end();
    this.listeners.clear();
  }

  // What a chart tells.

  private changed(chart: string, saved: SavedChart, before: SavedChart): void {
    this.undoable = null;
    if (!sameJson(saved.person ?? {}, before.person ?? {})) {
      const person = this.book.change(PERSON, personOf(before.person), personOf(saved.person)) as {
        settings: SavedModules;
      };
      for (const [name, each] of [...this.charts]) {
        if (name !== chart && !sameJson(each.settings().person ?? {}, person.settings)) {
          each.show({ ...each.settings(), person: person.settings });
        }
      }
    }
    if (!sameJson(saved.layout ?? {}, before.layout ?? {})) {
      if (this.openId) {
        this.keep(chart, before.layout, saved.layout);
      } else {
        if (!this.early.has(chart)) {
          this.early.set(chart, before.layout);
        }
        if (!this.isLoading) {
          this.useEarly();
        }
      }
    }
    this.wrote();
  }

  private isNew(chart: string, later: () => void): boolean | undefined {
    if (this.openId) {
      return this.first.get(chart) === this.openId;
    }
    // Not open yet, because somebody types on the page.
    if (this.newest()) {
      return false;
    }
    if (!this.sync || this.sync.state.loading === 'loaded') {
      return true;
    }
    this.asking.add(later);
    return undefined;
  }

  /** Into the open layout. */
  private keep(chart: string, before: SavedModules | undefined, now: SavedModules | undefined): void {
    const { opens } = this.present()[chart]!;
    const known = this.known ?? { version: 1, name: null, charts: {} };
    const withChart = (settings: SavedModules = {}, place = known.charts[chart]?.opens): StoredLayout => ({
      ...known,
      charts: { ...known.charts, [chart]: { ...known.charts[chart], opens: place ?? opens, settings } },
    });
    this.known = this.book.change(this.openId!, withChart(before), withChart(now, opens)) as StoredLayout;
  }

  private moved(chart: string, { symbol, interval, barWidth }: ChartState): void {
    // Without a layout too: for a trader who has set nothing yet, and for one whose layout is removed in another tab.
    for (const id of [this.openId, null]) {
      this.writeTab(`place/${id}/${chart}`, JSON.stringify({ symbol, interval, barWidth }));
    }
  }

  // What comes from another tab or device.

  private arrived(): void {
    // At once: a change of the person goes on from there.
    for (const chart of this.charts.keys()) {
      this.addBefore(chart);
    }
    const run = () => {
      if (!this.isLoading) {
        this.useEarly();
      }
      this.follow();
    };
    this.whenFree(run);
    this.tell();
  }

  /** Before the first chart nothing can jump, and whoever waits with `ready` has a field with the focus, such as that of a password. */
  private whenFree(run: () => void): void {
    if (this.here.page && this.charts.size) {
      this.here.page.whenFree(run);
    } else {
      run();
    }
  }

  /** What was changed here and can be stored nowhere, because a newer version of the page has stored it. */
  private get blocked(): readonly string[] {
    return [this.openId, PERSON].filter((id) => id !== null && this.book.isBlocked(id)) as string[];
  }

  private get isLoading(): boolean {
    return this.sync?.state.loading === 'loading';
  }

  /**
   * On a new device the layout that was stored last, with what a trader has changed while it was on its way. Symbol and interval stay. Else a
   * first one. Without a server it can be of another tab, and this one keeps its screen until something is changed here too. Then only the one
   * without a name counts: with a name the trader has made it for something else. `isChanged`: something is, beside what the charts have.
   */
  private useEarly(isChanged = false): void {
    if (this.openId) {
      return;
    }
    const early = [...this.early].filter(([chart]) => this.charts.has(chart));
    this.early.clear();
    const isOwn = isChanged || early.length > 0;
    const id = (this.sync || isOwn) && !this.visited.length ? this.newest(!this.sync) : null;
    if (!id) {
      return isOwn ? this.begin() : undefined;
    }
    this.openId = id;
    this.known = this.layout(id);
    if (this.here.before) {
      this.book.setFirst(id);
    }
    for (const [chart, before] of early) {
      this.keep(chart, before, this.charts.get(chart)!.settings().layout);
    }
    // The change can come out of a drag or a form.
    this.whenFree(() => {
      for (const [chart, to] of this.charts) {
        to.show(this.savedOf(chart));
      }
    });
    this.enter(id);
    this.tell();
  }

  /** The open layout as it is stored now. One that was removed elsewhere stays on the screen, and the next change stores it again. */
  private follow(): void {
    this.book.shown();
    const [was, next] = [this.known, this.layout(this.openId)];
    this.known = next ?? was;
    for (const [chart, to] of [...this.charts]) {
      const [now, saved] = [to.settings(), this.savedOf(chart)];
      const isOther = next && !sameJson(now.layout ?? {}, saved.layout ?? {});
      if (isOther || !sameJson(now.person ?? {}, saved.person ?? {})) {
        to.show(next ? saved : { ...saved, layout: now.layout });
      }
    }
    if (!sameJson(was, this.known)) {
      this.tell();
    }
  }

  private leave(): void {
    this.useEarly();
    this.sync?.leave();
  }

  // What is open.

  /** The first change makes the first layout, with all charts as they are. */
  private begin(): void {
    const id = newKey();
    this.isFirst(id);
    this.book.put(id, { version: 1, name: null, charts: this.present() } satisfies StoredLayout);
    for (const chart of this.charts.keys()) {
      this.first.set(chart, id);
      this.addBefore(chart);
    }
    this.enter(id);
  }

  /** The open layout is this one, and the charts stay as they are. */
  private enter(id: string | null): void {
    this.openId = id;
    this.known = this.layout(id);
    this.visited = [...this.visited.filter((each) => each !== id), ...(id ? [id] : [])];
    this.writeTab(OPEN, id);
    for (const [chart, to] of this.charts) {
      this.moved(chart, to.state());
    }
  }

  /** All charts get what this layout has. */
  private show(id: string): void {
    const charts = [...this.charts];
    this.openId = id;
    this.known = this.layout(id);
    // Before a chart moves: linked ones move each other, and that is written down too.
    const places = charts.map(([chart]) => this.placeOf(chart));
    const always = this.known?.always;
    const run = charts.reduceRight<() => void>(
      (inner, [, to]) =>
        () =>
          to.hold(inner),
      () => {
        for (const [chart, to] of charts) {
          to.show(this.savedOf(chart));
        }
        charts.forEach(([, to], i) => {
          // The symbol on the screen stays, except in a chart that has one for itself.
          const shares = charts.length === 1 || to.sharesSymbol();
          const [symbol, interval] = [shares ? isSymbol(always) && always : places[i]?.symbol, places[i]?.interval];
          to.go({ ...(symbol && { symbol }), ...(interval && { interval }) });
        });
      },
    );
    run();
    this.enter(id);
  }

  private edit(id: string, change: (layout: StoredLayout) => StoredLayout): void {
    // One that a newer version has stored since is still on the screen.
    const layout = this.layout(id) ?? (id === this.openId && this.book.isNewer(id) ? this.known : null);
    if (!layout) {
      return;
    }
    this.undoable = null;
    const value = this.book.change(id, layout, change(layout));
    if (id === this.openId) {
      this.known = value as StoredLayout;
    }
    this.wrote();
  }

  // What is stored.

  /** What `localSaved` has kept for this chart, as long as it counts: until there is a layout, and then in that one. */
  private before(chart: string) {
    const { first, hasLayouts, rows } = this.book;
    let old = this.old.get(chart);
    if (!old) {
      const { saved, last } = this.here.before?.(chart) ?? { saved: {}, last: null };
      old = { saved, last };
      if (hasLayouts) {
        this.old.set(chart, old);
      }
    }
    const { saved, last } = old;
    const counts = first === null ? !hasLayouts : first === this.openId;
    // Of what is no text of ours the chart tells at its first start.
    const usable = (settings: SavedModules | undefined) => (!rows.length || isObject(settings) ? settings : undefined);
    return {
      last: counts ? last : null,
      layout: counts ? usable(saved.layout) : undefined,
      person: usable(saved.person),
    };
  }

  /** Before the first layout is stored. */
  private isFirst(id: string): void {
    if (this.here.before && !this.book.hasLayouts) {
      this.book.setFirst(id);
    }
  }

  private addBefore(chart: string): boolean {
    const { person } = this.before(chart);
    return !!person && this.book.addBefore(personOf(person));
  }

  private layout(id: string | null): StoredLayout | null {
    const value = id && this.book.row(id)?.value;
    return isLayout(value) ? value : null;
  }

  private found = (id: string | null) => (this.layout(id) ? id : null);

  private newest(isUnnamed = false): string | null {
    const all = this.book.rows.filter(({ id }) => {
      const layout = this.layout(id);
      return layout && (!isUnnamed || layout.name === null);
    });
    return all.sort((a, b) => b.at - a.at)[0]?.id ?? null;
  }

  private placeOf(chart: string): LastView | null {
    return placeIn(this.readTab(`place/${this.openId}/${chart}`)) ?? placeIn(this.known?.charts[chart]?.opens);
  }

  private savedOf(chart: string): SavedChart {
    const before = this.before(chart);
    const person = this.book.row(PERSON)?.value as { settings?: SavedModules } | undefined;
    return {
      layout: this.known?.charts[chart]?.settings ?? before.layout,
      // What could not be stored stays on the screen.
      person:
        (this.book.isBlocked(PERSON) && this.charts.get(chart)?.settings().person) ||
        (person?.settings ?? before.person),
    };
  }

  /** What all charts have now. */
  private present(): Record<string, StoredChart> {
    return Object.fromEntries(
      [...this.charts].map(([chart, to]) => {
        const { symbol, interval } = to.state();
        return [chart, { opens: { symbol, interval: interval as Interval }, settings: to.settings().layout ?? {} }];
      }),
    );
  }

  private readTab(name: string): string | null {
    try {
      return this.here.tab.read(name);
    } catch {
      return null;
    }
  }

  private writeTab(name: string, text: string | null): void {
    try {
      this.here.tab.write(name, text);
    } catch {} // Only the place is lost, and a trader can do nothing about it.
  }

  private made(): LayoutsState {
    const rows = this.book.rows;
    const layouts = rows.flatMap(({ id, value }) => {
      if (id === PERSON || value === null) {
        return [];
      }
      const isOfNewer = isNewer(value);
      const { name, always } = value as Partial<StoredLayout>;
      const shown = { name: typeof name === 'string' ? name : null, always: isSymbol(always) ? always : null };
      return isOfNewer || isLayout(value) ? [{ id, ...shown, isNewer: isOfNewer }] : [];
    });
    return Object.freeze({
      layouts: layouts.sort((a, b) => (a.name ?? '').localeCompare(b.name ?? '') || (a.id < b.id ? -1 : 1)),
      open: this.openId,
      savedAt: rows.length ? Math.max(...rows.map(({ at }) => at)) : null,
      ...(this.sync?.state ?? { saving: 'saved', loading: 'loaded', problem: null }),
      ...(this.blocked.length > 0 && { saving: 'waiting', problem: NEWER }),
      onlyHere: !this.storage,
      onlyOnThisPage: this.book.isLost && (!this.sync || this.book.unsent.length > 0),
      canUndo: this.undoable && this.undoable.shown,
    });
  }

  private wrote(): void {
    this.tell();
    this.sync?.later();
  }

  private tell(): void {
    this.current = this.made();
    for (const listener of [...this.listeners]) {
      if (this.listeners.has(listener)) {
        listener();
      }
    }
    const asking = [...this.asking];
    this.asking.clear();
    for (const later of asking) {
      later();
    }
  }
}
