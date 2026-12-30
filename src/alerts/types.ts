import type { Interval } from '../types.ts';

/** 'reaches': from either side. 'up': from below. 'down': from above. */
export type Crossing = 'reaches' | 'up' | 'down';

export type PriceRule = Readonly<{ kind: 'price'; price: number; when: Crossing }>;

/** What a trader can change. */
export type AlertFields = Readonly<{
  rule: PriceRule;
  /** Of the trader, for the message. Can be empty. */
  text: string;
  paused: boolean;
  /** Names of `channels` in the options. */
  channels: readonly string[];
}>;

/** When and at which price it has fired. Whole Unix milliseconds. */
export type Fired = Readonly<{ time: number; price: number }>;

/** The bar that the chart ended with when a price was chosen. A split makes another one of it. */
export type AlertBar = Readonly<{ time: number; interval: Interval; open: number }>;

export type Alert = AlertFields &
  Readonly<{
    id: string;
    /** `SymbolInfo.id` */
    symbolId: string;
    /** Null: it waits, or is paused. One that has fired never does so again. */
    fired: Fired | null;
    /** Another, higher one after each change of this alert. */
    rev?: number | undefined;
    /** The price step of its symbol. */
    tickSize?: number | undefined;
    /** Only of `localAlerts`, which nobody tells of a split. */
    bar?: AlertBar | undefined;
  }>;

/** One alert of your list. What is missing is empty: no text, no channels, not paused, not fired. */
export type AlertRow = Pick<Alert, 'id' | 'symbolId' | 'rule' | 'rev' | 'tickSize' | 'bar'> &
  Partial<Pick<Alert, 'text' | 'paused' | 'channels' | 'fired'>>;

/** All alerts of one account, over all symbols. One that is missing is gone. `rev`: another, higher one after each change of the list. */
export type AlertList = Readonly<{ alerts: readonly AlertRow[]; rev?: number | undefined }>;

/** What a trader has done. `requestId` is another one each time, for a server that remembers what it has done. */
export type AlertChange = Readonly<{ requestId: string; id: string }> &
  (
    | Readonly<{
        kind: 'create';
        /** `id` is a proposal: your list can have another one for it. */
        value: AlertFields & Readonly<{ symbolId: string; tickSize?: number | undefined; bar?: AlertBar | undefined }>;
      }>
    /** All of its fields, also those that stay. `basedOn`: the `rev` that the trader has seen, if you give one. Refuse it when yours is another one. */
    | Readonly<{
        kind: 'change';
        value: AlertFields & Readonly<{ bar?: AlertBar | undefined }>;
        basedOn: number | undefined;
      }>
    | Readonly<{ kind: 'remove'; basedOn: number | undefined }>
  );

/** The new list, nothing, or your sentence for the trader why not. After nothing the list is asked for again. */
export type AlertAnswer = AlertList | { readonly refused: { readonly text: string } } | void;

export type NewAlert = Readonly<{
  /** `SymbolInfo.id` of the symbol on the chart. */
  symbolId: string;
  price: number;
  /** Default: the first one of `available` in the options, which is 'reaches' unless you have changed it. */
  when?: Crossing | undefined;
  text?: string | undefined;
  /** Default false. */
  paused?: boolean | undefined;
  channels?: readonly string[] | undefined;
}>;

export type AlertChanges = Partial<AlertFields>;

/** Your class. It belongs to one account, and one object is enough for all charts of a page. */
export interface AlertSource {
  getAlerts(signal: AbortSignal): AlertList | Promise<AlertList>;
  /** Writes it. When it rejects, the next list shows whether it was saved. It is never sent again. Without it the alerts can only be looked at. */
  save?(change: AlertChange, signal: AbortSignal): AlertAnswer | Promise<AlertAnswer>;
  /**
   * Calls `changed` whenever the list is another one, and the chart asks for it again. `lost`: your connection is gone, so the chart
   * asks every 15 seconds and calls `watch` again each time. Call `lost` too when a socket has ended by itself: with `watch` the
   * chart relies on you. Returns what ends it. Without it the chart asks every 15 seconds.
   */
  watch?(changed: () => void, lost: () => void): () => void;
}

/** `localAlerts` of `@candlespan/core/storage`. The chart watches the prices for it, while it is open and shows the symbol. */
export interface AlertsHere extends Required<AlertSource> {
  readonly onlyHere: true;
  /** Only the first one that sees it. Null: it has fired already, or is another one now. */
  fire(item: Alert, fired: Fired): Promise<AlertList | null>;
}

/** Where a form of yours stands: an empty element in the dialog of the alerts. */
export type AlertForm = Readonly<{
  element: HTMLElement;
  /** Aborts when the form goes, also at a sign out. After that `save` rejects. */
  signal: AbortSignal;
  /** Null: a new one. */
  item: Alert | null;
  symbolId: string;
  tickSize: number;
  /** What it begins with. Give those back that your form does not show. */
  fields: AlertFields;
  /** As `add` and `change`. Then call `close`. */
  save(fields: AlertFields): Promise<Alert>;
  close(): void;
}>;

export interface AlertOptions {
  /** Default null: no alerts, for example until somebody has signed in. */
  source?: AlertSource | AlertsHere | null | undefined;
  /** The button "Alerts". Default true. Without it your page calls `open`. */
  controls?: boolean | undefined;
  /** Which conditions a trader can choose, the first one for a new alert. Default all three. An empty list: nobody can add one. */
  available?: readonly Crossing[] | undefined;
  /** Where your server can send a message, as `{ push: 'Push', mail: 'Email' }`. A trader chooses them for each alert. */
  channels?: Readonly<Record<string, string>> | undefined;
  /** Fills the form of an alert in the place of ours. What it returns cleans up. */
  form?: ((place: AlertForm) => void | (() => void)) | undefined;
  /** A plus where the crosshair meets the prices, as `orderEntry` has one. Default false: the menu of a right click has the same. */
  plus?: boolean | undefined;
  /**
   * An alert has fired since the chart shows the list. Once for each one and chart: two charts with the same source of a server both
   * call it. With `localAlerts` only one of all charts and tabs does.
   */
  onFire?: ((item: Alert & { readonly fired: Fired }) => void) | undefined;
  /** Of the lines. Default: the color of the focus in the theme, a violet. */
  color?: string | undefined;
}

export interface AlertsNow {
  /** The last list of the source, over all symbols. */
  readonly all: readonly Alert[];
  /** Those that stand as lines on this chart. */
  readonly active: readonly Alert[];
  /** 'off': there is no source. 'failed': the source does not answer, and `all` is the last list that is known. */
  readonly status: 'off' | 'loading' | 'ready' | 'failed';
  /** The ids of those that are being written. A new one is not in `all` until it is saved. */
  readonly pending: readonly string[];
  /** Whether `undo` has something to take back. */
  readonly canUndo: boolean;
}

/** `chart.modules.alerts` */
export interface AlertsApi {
  readonly now: AlertsNow;
  /** Calls it now, and after every change. Returns its end. */
  watch(listener: () => void): () => void;
  readonly isOpen: boolean;
  /** The list. `at`: the button of your page that was pressed, which gets the focus back. */
  open(at?: HTMLElement): void;
  close(): void;
  /** The form of a new one, on the nearest step. Throws if nobody can add one there now, as on another symbol. */
  create(at: { readonly symbolId: string; readonly price: number }): void;
  /** The form of one of `now.all`. Throws if it cannot be changed here now. */
  edit(item: Alert): void;
  /** Resolves when it is saved. Rejects with a reason for the trader, or a `TypeError` for a wrong value. The same holds for each of these. */
  add(alert: NewAlert): Promise<Alert>;
  /** `item` as `now.all` has it. Another device can have changed it since, and then nothing is written. */
  change(item: Alert, changes: AlertChanges): Promise<Alert>;
  remove(item: Alert): Promise<void>;
  /** Takes back the last move, pause or removal, as long as nobody has changed that alert since. */
  undo(): Promise<void>;
  /** Asks the source again. */
  reload(): void;
  /** What is missing stays, and `undefined` is the default. Throws for a wrong one before anything changes. */
  update(options: AlertOptions): void;
}
