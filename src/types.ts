import type { ModuleApis, ReadyApis, SavedChart, SettingName } from './module-apis.ts';
import type { ModuleEntry } from './module-types.ts';

/** Later versions can add codes, so keep a `default`. */
export type ChartErrorCode =
  | 'datafeed'
  | 'invalid-data'
  | 'interval-unavailable'
  /** @deprecated Never reported any more: without WebGL2 the chart is drawn on a 2D canvas. */
  | 'webgl-unavailable'
  | 'render-failed'
  /** The module is gone. */
  | 'module-failed'
  /** The module has reported something and goes on. */
  | 'module-error'
  /** `onSave` threw, so the last change of the trader is not stored. */
  | 'save-failed';

export class ChartError extends Error {
  // A field and not an assignment, which throws on a page that has frozen Error.prototype.
  override readonly name = 'ChartError';
  readonly code: ChartErrorCode;
  /**
   * Name of the module that it is about: a `module-failed` or `module-error`, also one of a store of the page such as
   * `layoutStore`, and every error of a symbol that a module has loaded. Undefined for one of the main symbol, and for a module that could not be loaded.
   */
  readonly module: string | undefined;
  // The library of ES2020 and ES2021 does not have it. Without `declare` the field would wipe what `super` has set.
  declare readonly cause?: unknown;

  // Not `ErrorOptions`: an app that compiles with the library of ES2020 or ES2021 does not have it.
  constructor(code: ChartErrorCode, message: string, options?: { cause?: unknown; module?: string | undefined }) {
    super(message, options);
    this.code = code;
    this.module = options?.module;
  }
}

export type IntervalUnit = 's' | 'm' | 'h' | 'D' | 'W' | 'M';
export type Interval = `${number}${IntervalUnit}`;

/**
 * All colors are CSS color strings, and `fontFamily` is as in CSS. What a canvas cannot read, such as `var(--font)`, makes
 * `theme()` a `module-failed`. A translucent background is mixed with black.
 */
export interface Theme {
  background: string;
  grid: string;
  text: string;
  up: string;
  down: string;
  crosshair: string;
  fontFamily: string;
  /** The look of menus, buttons, fields and popups, of the chart and of modules. The defaults follow from the colors above. */
  controls?:
    | {
        /** Background of a popup. Always painted opaque. Default: the background, on a dark theme with 5 % of the text color. */
        popover?: string | undefined;
        /** Border of a popup. Default: the text color at 14 %. */
        border?: string | undefined;
        /** Border of a field or a button. Default: the text color at 22 %. */
        input?: string | undefined;
        /** Behind what is hovered or chosen. Default: the text color at 10 %. */
        accent?: string | undefined;
        /** Text and icon of a button that is hovered or open. Default: the text color. */
        accentForeground?: string | undefined;
        /** Behind the main button. Default: the text color. */
        primary?: string | undefined;
        /** Text and icon of the main button. Default: the background. */
        primaryForeground?: string | undefined;
        /** Secondary text. Default: 74 % of the text color, 26 % of the background. */
        mutedForeground?: string | undefined;
        /**
         * Border of what has the focus. 40 % of it is around the control. Default: the crosshair color, mixed with the text
         * color if its contrast is below 3.
         */
        ring?: string | undefined;
        /**
         * Border of a field with a wrong value, and the text that says why. Default: the down color, mixed with the text
         * color if its contrast on a popup is below 4.5.
         */
        destructive?: string | undefined;
        /**
         * Of the corners of a popup, in CSS pixels. Those of an item or a field in it are 5 less, so both curves run in
         * parallel. A button has an eighth more: with the default of 16 it is a capsule.
         */
        radius?: number | undefined;
        /**
         * Popups that let the chart shine through: how opaque they are, 0 to 1, and how far what is behind them is blurred, in
         * CSS pixels. They are solid without it, and for who has asked for more contrast or less transparency.
         */
        glass?: { opacity: number; blur: number } | false | undefined;
      }
    | undefined;
  /** What belongs to the look but is an option of the chart. An option that the page has set counts more, value by value. */
  defaults?: Pick<ChartOptions, 'candles' | 'grid' | 'lastPrice'> | undefined;
}

/**
 * `E` stands for the entries of `modules`. Of `candles` and what follows it, everything but the formats is plain data.
 * Every value is optional, `undefined` is its default, `false` turns a whole part off, and `update` replaces a group as
 * a whole.
 */
export interface ChartOptions<E extends ModuleEntry = ModuleEntry> {
  symbol: string;
  interval: Interval;
  datafeed: Datafeed;
  /** IANA name. Default: the timezone of the symbol. */
  timezone?: string | undefined;
  /** What the chart has besides candles. The order decides what is drawn on top. Compared by identity. */
  modules?: readonly E[] | undefined;
  /**
   * What traders cannot change: 'volume.height'. The value of the page counts, `set` of the module throws, and what a
   * trader has stored stays there. Compared by content.
   */
  fixed?: readonly NoInfer<SettingName<E>>[] | undefined;
  /**
   * What the trader has set the last time. Read once, at the start: later it is `chart.open()`. What does not fit costs only
   * itself.
   */
  saved?: NoInfer<SavedChart<E>> | undefined;
  /**
   * The zoom of `LastView`. Counts once, over `view.barWidth`, and is cut to the limits of `view`. Not a number: it does not
   * count.
   */
  barWidth?: number | undefined;
  /** Default: `console.error`. */
  onError?: ((error: ChartError) => void) | undefined;
  /** Called after a change of the state, not for price updates and not before createChart has returned. */
  onChange?: ((state: ChartState) => void) | undefined;
  /**
   * After every change by the trader, with all of it, also while they type. `before` is what the chart had at its start, at the last
   * `open`, or at the last call that did not throw. A list with keys that is stored for the first time has its default there:
   * that is what it was made from. Several changes that come while it runs are told together, with the newest text.
   * If it throws, `onError` gets 'save-failed', and the chart goes on.
   */
  onSave?: ((saved: NoInfer<SavedChart<E>>, before: NoInfer<SavedChart<E>>) => void) | undefined;
  /**
   * What the chart shows now, for a strip of the page: at most once per frame, also with `legend: false`. Null at once when
   * that is nothing, for example because another symbol loads.
   */
  onReadout?: ((readout: Readout | null) => void) | undefined;

  candles?:
    | {
        /** Width of a body as a share of the bar, 0.1 to 1. Default 0.7. */
        width?: number | undefined;
        /** High and low. Default `true`. */
        wicks?: boolean | undefined;
        /** A close above the open is an outline, if there is room for one, so color is not the only sign. Default `true`. */
        hollow?: boolean | undefined;
      }
    | undefined;
  /** The lines behind the candles, in all panes. */
  grid?:
    | false
    | {
        /** Default `false`. */
        vertical?: boolean | undefined;
        /** Default `true`. */
        horizontal?: boolean | undefined;
      }
    | undefined;
  /** With `false` the legend stays on the last bar. */
  crosshair?:
    | false
    | {
        /** Default `true`. */
        vertical?: boolean | undefined;
        /** Default `true`. */
        horizontal?: boolean | undefined;
        /** Price and time at the pointer, on the axes. Default `true`. */
        labels?: boolean | undefined;
      }
    | undefined;
  lastPrice?:
    | false
    | {
        /** From the last bar to the axis, or through the whole plot. Drawn below all lines of modules. Default `'short'`. */
        line?: false | 'short' | 'full' | undefined;
        /** Of the line and the label: that of the text, or up and down as the last candle. Default `'text'`. */
        color?: 'text' | 'direction' | undefined;
        /** On the price axis. Default `true`. */
        label?: boolean | undefined;
      }
    | undefined;
  /** That the prices are not live, and messages about modules such as "volume: error", are shown in any case. */
  legend?:
    | false
    | {
        /** Symbol and interval. Default `true`. */
        symbol?: boolean | undefined;
        /** Which bar the prices are of, its time, and a sign for up or down. Default `true`. */
        time?: boolean | undefined;
        /** Open, high, low and close of that bar. Default `true`. */
        prices?: boolean | undefined;
        /** The rows of the modules. Default `true`. */
        modules?: boolean | undefined;
        /** Opacity of a background behind the texts, 0 to 1. Default 0: they have a soft edge, and fade over candles. */
        background?: number | undefined;
      }
    | undefined;
  /** With `false` it takes no room, and prices that a user has scaled fit the candles again. */
  priceAxis?:
    | false
    | {
        /** Free room above and below the visible prices, as a share of their span, 0 to 1. Default 0.1. */
        margin?: number | undefined;
        /** CSS pixels, 0 to 10000. The axis gets wider if a label needs it. Default 56. */
        minWidth?: number | undefined;
        /**
         * For every price of the chart, also in the legend. Gets it rounded to the decimals of `tickSize`, and unrounded if a
         * module asks for a text while no symbol is loaded.
         * Default: as in the language of the chart.
         */
        format?: ((price: number) => string) | undefined;
      }
    | undefined;
  /** With `false` it takes no room. */
  timeAxis?:
    | false
    | {
        /** Gets the time of a bar, Unix milliseconds UTC. 'crosshair' is also for the legend. Default: by interval, timezone and language of the chart. */
        format?: ((time: number, kind: 'tick' | 'crosshair') => string) | undefined;
      }
    | undefined;
  view?:
    | {
        /** CSS pixels per bar at the start, inside of the two limits. Another one in `update` zooms at once. Default 8. */
        barWidth?: number | undefined;
        /** As far as a user can zoom out, 0.01 to 10000. Default 0.5. */
        minBarWidth?: number | undefined;
        /** As far as a user can zoom in, 0.01 to 10000. Default 100. */
        maxBarWidth?: number | undefined;
        /**
         * So many bars stay loaded while the last one is in view, 1000 or more. A tenth more than that, and the oldest ones go,
         * unless something on the chart needs them. They load again on demand. With `false` all stay. Default 50000.
         */
        maxBars?: number | false | undefined;
        /**
         * Empty bars at the right edge, 0 to 10000. In `update` it counts from the next End key, symbol or interval on.
         * Default 5.
         */
        rightBars?: number | undefined;
      }
    | undefined;
  /** What is off stays with the page. */
  input?:
    | false
    | {
        /** Moves the chart with mouse, pen or one finger. Default `true`. */
        drag?: boolean | undefined;
        /** Zooms, and sideways moves the chart. Default `true`. */
        wheel?: boolean | undefined;
        /** Two fingers on a touch screen or a trackpad, and Ctrl with the wheel. Default `true`. */
        pinch?: boolean | undefined;
        /** All keys of the chart. Buttons in the chart keep theirs. Default `true`. */
        keyboard?: boolean | undefined;
        /** Drag, wheel and double-click on the price axis. With `false` the prices always fit the candles. Default `true`. */
        priceAxis?: boolean | undefined;
      }
    | undefined;
  /** The heights of the panes below the candles, as shares of the chart without the time axis. */
  panes?:
    | {
        /** Of one pane, 0.01 to 0.9. Default 0.2. */
        height?: number | undefined;
        /** Of all of them together, 0.01 to 0.9. Default 0.5. */
        maxHeight?: number | undefined;
      }
    | undefined;
}

export interface Language {
  /** BCP 47, for numbers and dates, and the language of the texts. Default: the browser's. */
  locale?: string | undefined;
  /** English text -> translation. What is missing stays English. */
  texts?: Readonly<Record<string, string>> | undefined;
}

/** How prices are spread over the height of the main pane. */
export type ScaleName = 'linear' | 'logarithmic';

/** What the price axis writes: prices, or how much they have changed since a close that the chart names. In an index that close is 100. */
export type PriceLabels = 'price' | 'percent' | 'index';

export interface ChartState {
  /** As passed in. */
  readonly symbol: string;
  /** Null while loading. */
  readonly info: Readonly<SymbolInfo> | null;
  readonly interval: Interval;
  /**
   * About the data, so it stays as it is while a frame cannot be drawn: `onError` gets one `render-failed`, and nothing
   * tells when the chart is drawn again.
   */
  readonly status: 'loading' | 'ready' | 'empty' | 'failed';
  /**
   * IANA name of the clock on which this chart writes times: what a trader has chosen, else the page, else that of the
   * symbol. On D, W and M there are only dates, and they do not depend on it. Null while nobody knows it.
   */
  readonly timezone: string | null;
  /** The text on the chart while the status is 'failed'. */
  readonly message: string | null;
  readonly live: boolean;
  /** Of the last theme in `modules`, or the default one. */
  readonly theme: Theme;
  /** Of the last language in `modules`, or {}. */
  readonly language: Language;
  /**
   * `id` of what stands in the place of the candles. Without a module 'candles'. After a change `onChange` hears of it when
   * a frame has shown it.
   */
  readonly chartType: string;
  /**
   * Of the main pane, the others are always linear. It is what is shown, which can differ from what a module has chosen.
   * After a change `onChange` hears of it when a frame has shown it.
   */
  readonly scale: ScaleName;
  /**
   * What the axis of the main pane writes. As `scale`, it is what is shown: 'price' although a module has chosen something else,
   * while the first visible close is at or below 0.
   */
  readonly priceLabels: PriceLabels;
  /** CSS pixels per bar. Told when the zoom has rested for 300 ms. */
  readonly barWidth: number;
}

/** Where somebody was. Fits into `createChart`, beside the `view` of the page. */
export interface LastView {
  readonly symbol: string;
  readonly interval: Interval;
  readonly barWidth?: number | undefined;
}

/**
 * `E` stands for the modules that the chart can have, given by the list it was created with. A plain `Chart` can be any
 * chart, so its `update` takes no module, only an empty list. A wrapper that hands on all options keeps a
 * `Chart<ModuleEntry>`.
 */
export interface Chart<E extends ModuleEntry = never> {
  /** What `onChange` was told last, or would have been told. */
  readonly state: ChartState;
  /** The APIs of the modules that are attached now, by name. The functions of one that has left do nothing. */
  readonly modules: ModuleApis<E>;
  /** What the trader has set, also in modules that load, have failed, or are unknown here. The same object until something changes. */
  readonly saved: SavedChart<E>;
  /** In place of all that was set. Only modules whose values differ hear of it. Does not call `onSave`. */
  // As a method, a chart with other modules would pass for this one.
  open: (saved: SavedChart<E>) => void;
  /**
   * Waits until all modules of the list are attached, also those that load lazily. Rejects with the `ChartError` of the
   * first one that failed, or with an `AbortError` when the chart is destroyed.
   * The type names every module that the chart can have. To read one that is not there, because a condition or `update` left it out of
   * the list, throws. `chart.modules` has undefined for it.
   */
  ready(): Promise<ReadyApis<E>>;
  /** `undefined` puts an optional setting back to its default. Bad values, unknown names, `saved` and `barWidth` throw before anything changes. */
  // As a method, a chart with other modules would pass for this one.
  update: (changes: Partial<Omit<ChartOptions<E>, 'saved' | 'barWidth'>>) => void;
  /**
   * For a Back key of your app: closes the menu, panel or dialog that was opened last, as Escape does there. False: nothing was
   * open. An element of a module of yours that closes with Escape is found by the attribute `data-candlespan-open`, with
   * `performance.now()` from when it opened.
   */
  closeTop(): boolean;
  /** Loads everything again, for example after a split. The old bars stay, marked "Not live", until the new ones are there. */
  reload(): void;
  /**
   * Writes the colors of the chart to an element of the page, now and after each change of the theme, as
   * `--candlespan-background`, `-text`, `-up`, `-down` and those of `theme.controls`, such as `--candlespan-popover`.
   * Returns what stops it and takes them off again, as `destroy` does.
   */
  applyTheme(element: HTMLElement): () => void;
  /** Stops requests, removes DOM and listeners. */
  destroy(): void;
}

/** The bar under the crosshair, or the last one, as the chart writes it. */
export interface Readout {
  /** As passed in. */
  readonly symbol: string;
  readonly interval: Interval;
  readonly bar: Readonly<Bar>;
  /** Date, time and zone of the bar, as in the legend. */
  readonly time: string;
  /** False: it is the last bar. */
  readonly selected: boolean;
  /** Its close against its open. */
  readonly direction: Direction;
  readonly prices: { readonly open: string; readonly high: string; readonly low: string; readonly close: string };
  /** The close of the last bar, which is no price to deal at. `time` is when that bar opens. */
  readonly last: { readonly price: number; readonly text: string; readonly time: number };
  /** False: say so next to the prices. */
  readonly live: boolean;
  /** What the prices mean and what is missing, such as "Heikin-Ashi" or "volume: error". Show all of them. */
  readonly notices: readonly string[];
  /** Of modules, such as the values of indicators at this bar. */
  readonly rows: readonly {
    /** Unique in the chart, and it stays when rows change places. */
    readonly key: string;
    /** 0 is the main one. */
    readonly pane: number;
    readonly label: string;
    /** `late`: it is not of the newest prices yet. Say so next to it. */
    readonly values: readonly { readonly text: string; readonly color: string; readonly late?: boolean }[];
    /** Why values are missing, for example. */
    readonly note?: { readonly text: string; readonly kind: 'quiet' | 'error' };
  }[];
}

export type Direction = 'up' | 'down' | 'flat';

export interface Bar {
  /** When the bar opens, Unix milliseconds UTC. For `D`, `W` and `M` intervals midnight UTC of the trading day. */
  time: number;
  open: number;
  high: number;
  low: number;
  close: number;
  volume?: number | undefined;
  /**
   * True: nothing of this bar changes any more. Missing: not known, then a bar counts as closed when the next one has begun. It
   * stays true as long as prices and volume are the same, also when history without the field takes the place of the bar.
   */
  closed?: boolean | undefined;
}

export interface SymbolInfo {
  /** Unique, passed back to the datafeed. */
  id: string;
  /** Shown in the legend. */
  name: string;
  /** Smallest price step, for example 0.01. */
  tickSize: number;
  /** IANA name of the exchange timezone. */
  timezone: string;
  /** Intervals this symbol can be shown in. */
  intervals: readonly Interval[];
  /** ISO 4217, for a word in the row of a compared symbol. Nothing is converted. */
  currency?: string | undefined;
  /**
   * That the prices come late: by how many milliseconds, `true` if nobody knows, or `'end-of-day'`. The chart says it next to them.
   * `live` still tells of the connection alone.
   */
  delayed?: number | boolean | 'end-of-day' | undefined;
  /** When it has bars. The chart itself does without them, a module can show them. */
  hours?: TradingHours | undefined;
}

export type Weekday = 'mon' | 'tue' | 'wed' | 'thu' | 'fri' | 'sat' | 'sun';

/**
 * Around the clock, or a week of sessions such as '09:30-16:00' on the clock of `SymbolInfo.timezone`. An end that is not
 * after its start begins on the evening before: '18:00-17:00' of a Monday starts on Sunday. An end after midnight goes on
 * from 24:00: '09:00-25:30'.
 */
export type TradingHours =
  | '24/7'
  | {
      /** By trading day, in the order of time. A day that is missing is closed. */
      readonly week: { readonly [Day in Weekday]?: readonly string[] | undefined };
      /**
       * Holidays and short days, by date: `{ '2026-12-25': [], '2026-12-24': ['09:30-13:00'] }`. Missing says that nobody
       * knows them, and {} that there are none.
       */
      readonly exceptions?: Readonly<Record<string, readonly string[]>> | undefined;
    };

export interface LiveRequest {
  symbol: SymbolInfo;
  interval: Interval;
}

export interface BarsRequest extends LiveRequest {
  /** Only bars older than this are wanted. Missing for the newest page. */
  before?: number | undefined;
  limit: number;
}

export interface LiveHandlers {
  onBar(bar: Bar): void;
  /** Live data stopped. */
  onDisconnect(): void;
  /** Live data is back, bars may be missing. */
  onReconnect(): void;
}

export interface Datafeed {
  resolveSymbol(symbol: string, signal: AbortSignal): Promise<SymbolInfo>;

  /** The newest bars that fit the request, oldest first. An empty list means that there are no older ones. */
  getBars(request: BarsRequest, signal: AbortSignal): Promise<readonly Bar[]>;

  /** Returns what ends the subscription. */
  subscribeBars(request: LiveRequest, handlers: LiveHandlers): () => void;
}
