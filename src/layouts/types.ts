import type { SavedChart, SavedModules } from '../module-apis.ts';
import type { ShownText } from '../text.ts';
import type { ChartState, Interval, LastView } from '../types.ts';

export type Json = null | boolean | number | string | readonly Json[] | { readonly [name: string]: Json };

/** What is stored of a layout. Whatever we do not know in it is kept. */
export interface StoredLayout {
  readonly version: 1;
  /** Null: never named. It is shown as "My layout", in the language of the trader. */
  readonly name: string | null;
  readonly charts: { readonly [chart: string]: StoredChart };
  /** "Always open with ACME": the symbol. */
  readonly always?: string | undefined;
  /** Yours, such as how many charts there are. */
  readonly page?: Json | undefined;
}

export interface StoredChart {
  /** Where a device begins that has never had this layout open. Written only together with a change of a setting: looking around is none. */
  readonly opens: { readonly symbol: string; readonly interval: Interval };
  readonly settings: SavedModules;
}

/** What a trader has set for all layouts, such as the colors of the candles. */
export interface StoredPerson {
  readonly version: 1;
  readonly settings: SavedModules;
}

/** A state from before a longer pause. `at`: its last change, in Unix milliseconds. */
export interface EarlierLayout {
  readonly at: number;
  readonly value: StoredLayout;
}

/** What a storage has under an id: that of a layout, or 'person' for what belongs to the trader. */
export interface LayoutRow {
  readonly id: string;
  /** One more with every change, from 1 on. */
  readonly rev: number;
  /** Null: it was removed. Keep such a row for 30 days, or another device brings the layout back. */
  readonly value: unknown;
  /** When it was stored, in Unix milliseconds. */
  readonly at: number;
}

export interface LayoutChange {
  readonly id: string;
  /** The `rev` that it was made from, 0 for a new one. If there is another one, nothing is stored. */
  readonly basedOn: number;
  readonly value: StoredLayout | StoredPerson | null;
  /** The trader goes back to an earlier version: what is there now has to stay among the earlier ones. */
  readonly keep?: true | undefined;
}

/** The trader reads the text, as 'Not saved. {text}'. */
export interface LayoutsRefused {
  readonly refused: ShownText;
}

/** What is there now: the change, or what another device has stored. Or why it cannot be stored. */
export type LayoutAnswer = LayoutRow | ({ readonly id: string } & LayoutsRefused);

export interface LayoutCall {
  /** Aborted after 15 s without an answer. */
  readonly signal: AbortSignal;
  /** The page is closed or hidden: `fetch` needs `keepalive`. */
  readonly leaving: boolean;
}

/** Your server. A throw and any other answer: not saved, and the page tries it again. */
export interface LayoutStorage {
  /** All rows of this trader, also the removed ones. */
  load(call: LayoutCall): Promise<readonly LayoutRow[] | LayoutsRefused>;
  /** One answer for each change. `applyLayouts` is the rule. */
  save(changes: readonly LayoutChange[], call: LayoutCall): Promise<readonly LayoutAnswer[] | LayoutsRefused>;
  /** The newest first. Missing: the trader has those that this browser has kept. */
  earlier?: ((id: string, call: LayoutCall) => Promise<readonly EarlierLayout[]>) | undefined;
  /** Calls `changed` when another device has saved, for example from your socket. Missing: the page asks when it is seen again. Returns the end of it. */
  watch?: ((changed: () => void) => () => void) | undefined;
}

/** Texts under names. `write` throws when the text is not stored. Null: there is none. */
export interface TextsHere {
  read(name: string): string | null;
  write(name: string, text: string | null): void;
}

export interface PageHere {
  /** Calls `seen` with false when the page is hidden or left, and with true when it is seen again. Returns the end of it. */
  watch(seen: (isSeen: boolean) => void): () => void;
  /** Calls it at once, or when nothing is dragged and no field or list is in use any more. Of several that wait only the last one. */
  whenFree(run: () => void): void;
}

/** What a store of layouts needs from a browser. `localLayouts` has it. */
export interface LayoutsHere {
  /** For all tabs. */
  readonly all: TextsHere & {
    names(): readonly string[];
    /** Another tab has written something. Returns the end of it. */
    watch(changed: () => void): () => void;
  };
  /** For this tab. `read` gives the text of the last tab if this one has none yet. */
  readonly tab: TextsHere;
  readonly page?: PageHere | undefined;
  /** What a chart has kept before there was a layout. */
  readonly before?: ((chart: string) => { readonly saved: SavedChart; readonly last: LastView | null }) | undefined;
}

export interface LayoutInList {
  readonly id: string;
  /** Null: never named. */
  readonly name: string | null;
  readonly always: string | null;
  /** It was stored by a newer version of this page, and cannot be opened here. */
  readonly isNewer: boolean;
}

/** A new object after every change. */
export interface LayoutsState {
  /** By name. */
  readonly layouts: readonly LayoutInList[];
  /** Its id. Null: there is none, and the next change of a trader creates one. */
  readonly open: string | null;
  /** When something was stored the last time. Null: never. */
  readonly savedAt: number | null;
  /**
   * 'waiting': your server did not take it, and the store tries again. Until then it is in this browser. Also when a newer version of this page
   * has stored the open layout: then what is changed here is only on this page, and `problem` says so.
   */
  readonly saving: 'saved' | 'saving' | 'waiting';
  /** 'not-loaded': your server did not give them, and the store tries again. Those of this browser are there. */
  readonly loading: 'loaded' | 'loading' | 'not-loaded';
  /** Why, for the trader: the text of your server, or that it needs a newer version of this page. */
  readonly problem: ShownText | null;
  /** There is no server: nobody has them on another device. */
  readonly onlyHere: boolean;
  /** The browser stores nothing: everything is lost with the page. */
  readonly onlyOnThisPage: boolean;
  /** What `undo` would take back, until the next change: the same object as long as it can. `name` as in the list. */
  readonly canUndo: { readonly is: 'removed' | 'went-back'; readonly name: string | null } | null;
}

/** One for each trader, for all charts of the page. */
export interface LayoutStore {
  /**
   * For `createChart`: where this tab was with the open layout, or else the last one, with the symbol of "Always open with". A linked chart
   * whose trader has switched off that it shares its symbol keeps its own. Null: this chart was never there. Your page decides whether it
   * follows.
   */
  last(chart: string): LastView | null;
  /** For `createChart` on a new device: at once if this browser has a layout, or when the server has answered, after 2 s at the latest. */
  ready(): Promise<void>;
  readonly state: LayoutsState;
  /** Calls it now, and after every change. Returns the end of it. */
  watch(listener: () => void): () => void;
  /** The symbol stays, if the layout has none to open with. */
  open(id: string): void;
  /** A copy of the open one, or with 'page' an empty one, as your page has set up the charts. It is open then. Returns its id. */
  create(name: string, from?: 'open' | 'page'): string;
  rename(id: string, name: string): void;
  /** Null: the symbol stays when the layout opens. */
  setAlways(id: string, symbol: string | null): void;
  remove(id: string): void;
  undo(): void;
  /** The newest first. */
  earlier(id: string): Promise<readonly EarlierLayout[]>;
  goBack(id: string, at: number): void;
  /** What `setPage` has stored in the open layout. */
  readonly page: Json | null;
  /** Something of your own in the open layout, such as how many charts there are. */
  setPage(page: Json): void;
  /** A chart comes in. The module `layouts` calls it. */
  join(chart: string, to: ChartWithLayouts): JoinedChart;
  /**
   * Sends what the server does not have yet, for example before a trader signs out. Gives how many layouts still wait, and what belongs to
   * the person counts as one. Never rejects.
   */
  flush(): Promise<number>;
  /** The end. Destroy the charts first. */
  destroy(): void;
}

/** What a store does with a chart. */
export interface ChartWithLayouts {
  state(): ChartState;
  settings(): SavedChart;
  /** Whether other charts follow its symbol. */
  sharesSymbol(): boolean;
  show(saved: SavedChart): void;
  go(place: { readonly symbol?: string | undefined; readonly interval?: Interval | undefined }): void;
  hold(run: () => void): void;
}

/** What a chart tells a store. */
export interface JoinedChart {
  /** For its start. */
  readonly saved: SavedChart;
  changed(saved: SavedChart, before: SavedChart): void;
  /** Whether it is in no layout that the trader had before. Undefined: the server has not said yet, and `later` is called once it has. */
  isNew(later: () => void): boolean | undefined;
  moved(state: ChartState): void;
  leave(): void;
}
