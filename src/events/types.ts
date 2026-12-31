import type { SettingsApi } from '../module-types.ts';

/** The kinds that need no word from you. */
export type Standard = 'trade' | 'dividend' | 'earnings' | 'split' | 'news';

type Trade = {
  /** Unix milliseconds, a whole number. */
  time: number;
  side: 'buy' | 'sell';
  /** `unit` in the language of your trader, such as 'shares'. */
  quantity: { readonly units: number; readonly unit: string };
  /** What was paid. */
  price: number;
  /**
   * The same price on the basis of the bars, for example 51.25 for 102.50 after a split of two for one. Missing: it is `price`. Null:
   * nobody knows it, and then the trade stands below the prices.
   */
  chartPrice?: number | null | undefined;
};

/** Unix milliseconds, or a whole trading day at the exchange such as '2026-03-17'. */
type When = number | string;

type Fields<K> = K extends 'trade'
  ? Trade
  : /** The day without the right to it, and cash for one share. */
    K extends 'dividend'
    ? { time: When; amount: number; currency: string }
    : /** Null: the date is not known yet. */
      K extends 'earnings'
      ? { time: When | null; period: string; detail?: string | undefined }
      : /** Two for one is `before: 1, after: 2`. */
        K extends 'split'
        ? { time: When; before: number; after: number }
        : { time: When; title: string; detail?: string | undefined };

/** Something that has happened, or will. `id` is unique for its symbol over all kinds, and stays when anything else is corrected. */
export type ChartEvent<K extends string = Standard> = {
  [P in K]: Readonly<{ kind: P; id: string; /** `SymbolInfo.id` */ symbolId: string } & Fields<P>>;
}[K];

export interface EventRequest<K extends string = Standard> {
  readonly symbolId: string;
  /** All kinds that a trader can show, also those that are hidden now. */
  readonly available: readonly K[];
  /** Unix milliseconds. `from` counts and `to` does not. */
  readonly from: number;
  readonly to: number;
}

/** Your class, as `Datafeed`. One object is enough for all charts of a page. It belongs to one account. */
export interface EventSource<K extends string = Standard> {
  /** All of this range, and those without a date. What is missing in the answer is gone. */
  getEvents(
    request: EventRequest<K>,
    signal: AbortSignal,
  ): readonly ChartEvent<K>[] | Promise<readonly ChartEvent<K>[]>;
  /** Tells what is new, corrected or gone from now on. `lost`: your connection is gone. Returns what ends it. */
  watch?(symbolId: string, tell: (change: EventChange<K>) => void, lost: () => void): () => void;
}

export interface EventChange<K extends string = Standard> {
  /** New ones, and whole corrected ones with the id that they had. */
  readonly changed?: readonly ChartEvent<K>[] | undefined;
  /** The ids of what is gone. */
  readonly removed?: readonly string[] | undefined;
}

/** What a trader sets, and what a layout keeps. */
export type EventSettings<K extends string> = { hidden: readonly K[] };

export type EventLook<P extends string> = {
  /** The name of the kind, in the language of your trader. */
  label?: string | undefined;
  /** One letter in place of ours. A trade keeps its triangle. */
  mark?: string | undefined;
  color?: string | ((event: ChartEvent<P>) => string) | undefined;
  /** In place of our short text about it. */
  text?: ((event: ChartEvent<P>) => string) | undefined;
};

export type EventOptions<K extends string = Standard> = {
  /** Which kinds there are, in this order. Default: trade, dividend, earnings, split, news. */
  available?: readonly K[] | undefined;
  /** A list, or what is asked for the dates in sight. Default: none. */
  source?: readonly ChartEvent<K>[] | EventSource<K> | undefined;
  /** False: no button of ours, only your code opens the list. Default true. */
  controls?: boolean | undefined;
  /** Until the trader chooses. Default: none. */
  hidden?: readonly K[] | undefined;
  looks?: { [P in K]?: EventLook<P> } | undefined;
  /** A trader has chosen one. `preventDefault()`: your page does the rest, and our text about it does not open. */
  onPress?: ((press: { readonly event: ChartEvent<K>; preventDefault(): void }) => void) | undefined;
  /** Fills the text about one. Returns what cleans up. Our heading and Close stay. */
  popup?:
    | ((place: {
        readonly event: ChartEvent<K>;
        /** Empty, and yours. */
        readonly element: HTMLElement;
        /** Aborts when it goes. */
        readonly signal: AbortSignal;
        close(): void;
      }) => void | (() => void))
    | undefined;
};

/** `chart.modules.events` */
export interface EventsApi<K extends string = Standard> extends SettingsApi<EventSettings<K>> {
  /** The list, or the text about one. */
  readonly isOpen: boolean;
  /** Opens the list. The focus goes back to what had it, or to `at`: the button of your page that was pressed. */
  open(at?: HTMLElement): void;
  close(): void;
  /** Asks the source again. */
  reload(): void;
  /**
   * What is missing stays, and `undefined` is the default. For `available` that is what `events(…)` has got at the start. Throws for a wrong
   * one before anything changes.
   */
  update(options: EventOptions<K>): void;
}
