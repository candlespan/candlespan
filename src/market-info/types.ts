import type { Panel } from '../controls/surface.ts';
import type { TradingHours, Weekday } from '../types.ts';

/** Your class. Called on the object, so `this` works, and a plain object fits too. One object serves all charts of a page. */
export interface MarketSource {
  /**
   * What you know about a market. `symbolId` is `SymbolInfo.id`. Everything in the answer is optional, `{}` is "nothing". It
   * replaces the answer before it. The signal aborts when the chart gets another symbol, and after 30 s. A throw or a
   * rejection is "could not be loaded", never "nothing is known".
   */
  info(symbolId: string, signal: AbortSignal): MarketInfo | Promise<MarketInfo>;
  /**
   * For what changes in the middle, such as a halt. Tell the present state at once at every call, and again when your
   * connection is back. Called before `info`. Ended and called again by "Retry" and `reload`, and when the page was hidden
   * or the device asleep for more than 30 s. Returns what ends it.
   *
   * `tell` gets the fields that have changed, each one whole. What it has set counts until it sets it again, or until the
   * answer to a later question names that field. Null names it, a missing field does not. `undefined`: you do not know it
   * any more.
   *
   * `lost`: your connection is gone. What was told stays, but the state has a `≈` until `status` is told again.
   */
  watch?(symbolId: string, tell: (changed: MarketInfo) => void, lost: () => void): () => void;
  /**
   * The clock of your server, Unix milliseconds. Asked at least once a minute, so work it out from what you know. "Open"
   * goes by it. Without it the clock of the device counts, and one that is wrong by an hour makes the state wrong by an hour.
   */
  time?(): number;
}

/**
 * Names stand as you give them: `description`, `exchange`. Every other text is shown in the language of the chart if its
 * texts have it, else as it is. A field that cannot be used is reported with its name, and the others are shown.
 */
export interface MarketInfo {
  /** The long name: 'Acme Corporation'. The short one is `SymbolInfo.name`. */
  readonly description?: string | undefined;
  /** Where it is traded, as a trader should read it. */
  readonly exchange?: string | undefined;
  readonly kind?:
    | Known<'Share' | 'Fund' | 'Index' | 'Currency pair' | 'Crypto' | 'Commodity' | 'Future' | 'Option' | 'CFD'>
    | undefined;
  /** What is bought: 'EUR' of EUR/USD. */
  readonly base?: string | undefined;
  /** When it can be traded. Missing: those of the datafeed are shown, all with a `≈`. The chart itself never reads these. */
  readonly hours?: MarketHours | undefined;
  /** What is true now and is not in the hours. Null: nothing special, and you would tell a halt. Missing: "open" keeps a `≈`. */
  readonly status?: MarketStatus | null | undefined;
  /** Your rows, below ours, in this order. */
  readonly groups?: readonly FactGroup[] | undefined;
}

/** A text that we have in all our languages, or one of yours. */
export type Known<Text extends string> = Text | (string & {});

/** Every `TradingHours` fits. A day can also have phases beside the main session, and a date a name. */
export type MarketHours =
  | TradingHours
  | {
      /** As in `TradingHours`: by trading day, a missing day is closed, '21:00-04:00' begins on the evening before. */
      readonly week: { readonly [Day in Weekday]?: readonly string[] | DayPhases | undefined };
      /** A date stands for its whole day, with all phases. Missing: nobody has told the holidays, and every day has a `≈`. */
      readonly exceptions?: Readonly<Record<string, readonly string[] | NamedDay>> | undefined;
      /** IANA name of the clock that they are written in. Default: `SymbolInfo.timezone`. */
      readonly timezone?: string | undefined;
    };

/** Two entries in `main` are a day with a break. Phases must not overlap. */
export interface DayPhases {
  /** The main session. `[]`: closed. */
  readonly main: readonly string[];
  /** Pre-market. */
  readonly before?: readonly string[] | undefined;
  /** After hours. */
  readonly after?: readonly string[] | undefined;
  /** Overnight. */
  readonly night?: readonly string[] | undefined;
}

/** `{ name: 'Christmas', main: [] }`. We have no names of days, so bring them in the languages of your page. */
export interface NamedDay extends DayPhases {
  readonly name?: string | undefined;
}

export type MarketStatus =
  /**
   * Counts more than the hours. `until`: how long your word counts, for example five minutes. After it the hours count
   * again, so an old "open" cannot stand all night. `closes`: when the market closes. Default: what the hours say, if they
   * say open too.
   */
  | {
      readonly state: 'open';
      readonly until: number;
      readonly closes?: number | undefined;
      readonly reason?: string | undefined;
    }
  /**
   * Counts until you say something else. `back`: when you expect it to go on. Without it no next opening is shown, also not
   * that of the hours.
   */
  | { readonly state: 'halted' | 'closed'; readonly reason?: string | undefined; readonly back?: number | undefined };

export interface FactGroup {
  readonly title?: string | undefined;
  /** Above the rows, for a few sentences about the market. What always has to be seen belongs into `MarketInfoOptions.pinned`. */
  readonly text?: string | undefined;
  readonly rows?: readonly Fact[] | undefined;
}

export interface Fact {
  /** Only a text. We translate the ones that your editor suggests. */
  readonly label: Known<
    | 'Base currency'
    | 'Price currency'
    | 'Price step'
    | 'Contract size'
    | 'Smallest order'
    | 'Largest order'
    | 'Order step'
    | 'Smallest stop distance'
    | 'Margin'
    | 'Commission'
    | 'Overnight, long'
    | 'Overnight, short'
    | 'Expires'
    | 'Country'
    | 'Sector'
    | 'ISIN'
  >;
  /** Our row goes, and this one stands among yours. */
  readonly replaces?: OurRow | undefined;
  /**
   * A number is written in the language of the chart. A `Date` is a moment, with its time on the clock of the chart.
   * `{ day: '2026-12-18' }` is a day without a time and never moves: the end of a contract, a dividend. Null: "Not known".
   * To have no row, leave it out.
   */
  readonly value: string | number | Date | { readonly day: string } | null;
  /** Behind the value: '%', 'USD', 'shares'. */
  readonly unit?: string | undefined;
  /** A smaller line below: 'Three times on Wednesday'. */
  readonly detail?: string | undefined;
  /** Makes the value a link that opens beside the page. Only https and http, but with `MarketInfoOptions.onLink` any text. */
  readonly link?: string | undefined;
}

/** The rows that the chart fills itself: `MarketInfo.base`, `SymbolInfo.currency` and `SymbolInfo.tickSize`. */
export type OurRow = 'base' | 'currency' | 'step';

export interface MarketInfoOptions {
  readonly source: MarketSource;
  /** 'side': beside the chart, or below a narrow one. Or an element of the page. Default 'side'. */
  readonly place?: 'side' | HTMLElement | undefined;
  /** In the row above the chart. Default true. */
  readonly controls?: boolean | undefined;
  /** The line on the chart as long as the market is not certainly open. Without it nobody sees a halt while the panel is shut. Default true. */
  readonly notice?: boolean | undefined;
  /** What the panel leaves out. The line and `now` still have it. */
  readonly without?: readonly ('state' | 'hours' | OurRow)[] | undefined;
  /** Always seen at the lower end of the panel, as large as the rows, also when nothing could be loaded. For a risk warning. We have no text for it. */
  readonly pinned?: string | HTMLElement | undefined;
  /**
   * Milliseconds until `info` is asked again while the page is visible, with `watch` too. Default 300000. An answer older
   * than this and 30 s is old, and "open" is not certain any more. 0: never by the clock, and no answer gets old. A
   * question that has failed is asked again after 30 s in any case.
   */
  readonly again?: number | undefined;
  /** In place of opening a link, for the viewer of an app or a document behind a sign-in. */
  readonly onLink?: ((link: string, symbolId: string) => void) | undefined;
  /** For tests. `now` is Unix milliseconds, and `MarketSource.time` counts more. */
  readonly clock?: { now(): number; after(milliseconds: number, run: () => void): () => void } | undefined;
}

/** `chart.modules.marketInfo`. `now` and `watch` need no panel, so you can draw your own. */
export interface MarketInfoApi extends Panel {
  /** What the panel and the line show. The same object until something changes. */
  readonly now: MarketNow;
  /** Calls it now, and after every change, also when the market opens or `isOpen` changes. Not for each minute. Returns the end of it. */
  watch(listener: () => void): () => void;
  /** Asks again, as "Retry" does, for the same user: what is shown stays until the answer is there. For another user see `update`. */
  reload(): void;
  /**
   * Missing stays, `undefined` is the default. `source` has none, so `undefined` throws there. Another `source` clears
   * everything first. Give a new one at every sign-in and sign-out, or facts of an account stay for the next person.
   */
  update(options: Partial<Omit<MarketInfoOptions, 'clock'>>): void;
}

/** `answer`, `is`, `what` and `phase` can get more words in a later version, so keep a `default` for each. */
export interface MarketNow {
  /** `SymbolInfo.id` that all of this is about. Null while the chart loads another symbol. */
  readonly symbolId: string | null;
  /** Of the class. 'old': it was asked again and failed, `info` is what it said before. */
  readonly answer: 'waiting' | 'here' | 'failed' | 'old';
  /** When `info` was given, Unix milliseconds. */
  readonly answered: number | null;
  readonly info: MarketInfo | null;
  /** Null while waiting for the first answer, unless `watch` has told a halt or the datafeed is closed. */
  readonly state: MarketState | null;
  /** Today and the six days after it, by trading day, also the closed ones. Empty: nobody has told the hours. */
  readonly days: readonly MarketDay[];
  /** The clock on which the panel writes them, `ChartState.timezone`. */
  readonly timezone: string | null;
}

export interface MarketState {
  /** 'unknown': nobody has told the hours. */
  readonly is: 'open' | 'before' | 'after' | 'night' | 'break' | 'closed' | 'halted' | 'unknown';
  /** False: it can be wrong, show it with `≈`. */
  readonly certain: boolean;
  /** Of the status, or the name of the day: 'Christmas'. */
  readonly reason: string | null;
  /**
   * What changes next: the session that is on ends, or one of any phase begins, or `back` of a halt. Null: nobody knows, or
   * the main session goes on for more than 8 days.
   */
  readonly next:
    | (MarketMoment & { readonly what: 'begins' | 'ends' | 'back'; readonly phase: MarketPhase | null })
    | null;
  /** When the main session begins, also if that is `next`. Null while it is on, and when nobody knows. */
  readonly opens: MarketMoment | null;
}

export interface MarketMoment {
  readonly time: number;
  readonly certain: boolean;
}

export type MarketPhase = keyof DayPhases;

export interface MarketDay {
  /** Midnight UTC of the trading day, as `Bar.time` on 1D. */
  readonly day: number;
  readonly name: string | null;
  /**
   * False: only the datafeed has told its hours, nobody has told the holidays for it, or the datafeed is closed while the
   * main session is on.
   */
  readonly certain: boolean;
  /** In the order of time, all phases. Empty: closed. */
  readonly sessions: readonly MarketSession[];
}

export interface MarketSession {
  readonly phase: MarketPhase;
  readonly start: number;
  readonly end: number;
}
