import type { InputRules, TakenInput } from './input-types.ts';
import type { LegendRows } from './legend-types.ts';
import type { ContextItem, MenuPart, MenuRules } from './menu-types.ts';
import type { OtherPrices, OtherSymbol, OtherSymbolRules } from './other-types.ts';
import type { OURS } from './ours.ts';
import type { ScaleSetting } from './scale-types.ts';
import type { ModuleSettings, Setting } from './settings-types.ts';
import type { ChartLink, LinkRules, WholeChart } from './whole-types.ts';
import type {
  Bar,
  ChartOptions,
  ChartState,
  Datafeed,
  Interval,
  Language,
  Readout,
  SymbolInfo,
  Theme,
} from './types.ts';

export type { ChoiceField, Field } from './controls/inputs.ts';
export type * from './input-types.ts';
export type * from './legend-types.ts';
export type * from './menu-types.ts';
export type * from './other-types.ts';
export type * from './scale-types.ts';
export type * from './settings-types.ts';
export type * from './whole-types.ts';

/**
 * A module that adds something to a chart. One without an API is a plain `ChartModule`.
 * `Api` is what the page can call as `chart.modules.<Name>`, and `Set` what a trader can set in it.
 */
export interface ChartModule<Name extends string = string, Api = never, Set extends object = {}> {
  /** For messages, and the key of the API, for example 'volume'. */
  readonly name: Name;
  /** How messages of the chart call it, translated: "Drawings: error". Default: its name. */
  readonly title?: string | undefined;
  /**
   * What a trader can set in it, with a field or a `read` for each. Stored under `name`. A second module with the same name
   * and such a table fails, and says why.
   */
  readonly settings?: { readonly [Key in keyof Set]-?: Setting<Set[Key]> } | undefined;
  /** Returns its API, and a cleanup for what it did besides the things added through `chart`. */
  attach(chart: ModuleChart<Set>): Attached<Api>;
}

type NoApi = void | (() => void);
type WithApi<Api> = { api: Api; cleanup?: (() => void) | undefined };

/** What `attach` returns. A module whose type names an API has to give it. */
type Attached<Api> = unknown extends Api ? NoApi | WithApi<Api> : [Api] extends [never] ? NoApi : WithApi<Api>;

/**
 * Any module, for code that handles modules of others. Do not declare your own one with it: its name and API are lost,
 * and with them those of all other modules in the list.
 */
export type AnyModule = ChartModule<string, unknown, any>;

/** Loads a module, and says "Drawings: loading" until it is attached, also without a legend and without bars. */
export interface TitledEntry<M> {
  readonly title: string;
  load(): Promise<M>;
}

/** A module, or what loads one. */
export type ModuleEntry<M extends AnyModule = AnyModule> = M | (() => Promise<M>) | TitledEntry<M>;

/** What brings a chart to a place. Nobody can write it: `@candlespan/core/places` has `places`. */
export interface PlaceRules {
  readonly [OURS]: 'places';
}

/** Whoever began something. What it began ends when the signal aborts. */
export interface Owner {
  readonly signal: AbortSignal;
}

/** What a trader can set over the options of the page. Each switch by itself: what is missing is as the page has it. */
export interface OptionsOver extends Pick<ChartOptions, 'timezone'> {
  /** True: the lines of the page, and both if it has none. */
  readonly grid?: boolean | undefined;
  /** True: also over `legend: false` of the page, and then only this one. */
  readonly prices?: boolean | undefined;
  readonly modules?: boolean | undefined;
  /** In place of `theme.up` and `theme.down`, for candles, volume, legend and every module that reads the theme. */
  readonly up?: string | undefined;
  readonly down?: string | undefined;
}

/** What a module can do with a chart. Experimental: it may still change until modules are complete. */
export interface ModuleChart<Set extends object = {}> {
  readonly main: Pane;
  /** What the trader and the page have set, by the table in `settings` of the module. */
  readonly settings: ModuleSettings<Set>;
  /** The axis follows the layers, with some room around them. A `range` without a `max` begins at `min`, for columns. */
  addPane(options?: {
    range?: { min: number; max?: number | undefined } | undefined;
    format?: ((value: number) => string) | undefined;
  }): Pane;
  /**
   * Shows an element around the chart, and returns its removal. 'top' is a row above the chart, and 'end' its right end.
   * Where the chart is narrower than 640 CSS pixels 'end' is the dock, one line of buttons at the very bottom that can be
   * pushed sideways. 'side' is right of the chart, or below it where both together are narrower than that. It takes the
   * size of its elements, up to half of the width or 60% of the height, then it scrolls. The element that came last stands
   * on top there. 'left' is for a narrow bar of buttons, as high as the chart. Where the chart is narrower than 640 CSS
   * pixels it is not shown: a `ResizeObserver` tells your element of a width of 0. 'over' takes no room, it is for a `<dialog>`. An element of the page is a place too, and the page says how
   * large that is. Without elements there is no row, no dock and no side. All have the colors of `theme.controls` as custom
   * properties: `--candlespan-popover`, `-border`, `-input`, `-accent`, `-accent-foreground`, `-primary`,
   * `-primary-foreground`, `-muted-foreground`, `-ring`, `-halo`, `-destructive` and `-radius`. A popup
   * with `position: absolute`, `box-sizing: border-box`, `top: var(--candlespan-popup-top)`,
   * `bottom: var(--candlespan-popup-bottom)` and `max-height: var(--candlespan-height)` opens down from the row and up from
   * the dock, and ends inside the chart, if nothing around it has a `position`. An element that goes while the focus is in
   * it gives the focus to the chart.
   */
  addElement(place: 'top' | 'end' | 'left' | 'side' | 'over' | HTMLElement, element: HTMLElement): () => void;
  /** Gives the keyboard focus to the chart, for example when a popup closes and what opened it is gone. */
  focus(): void;
  /** Calls it now, and after every change. */
  watch(listener: (state: ChartState) => void): void;
  /** Calls it now, and after every change of what the chart shows. As `onReadout` of the options. */
  watchReadout(listener: (readout: Readout | null) => void): void;
  update(changes: { symbol?: string; interval?: Interval }): void;
  /**
   * Loads another symbol, after the first page of the main one. `rules` is `otherSymbols` of `@candlespan/core/other-symbols`. It
   * stays with this datafeed, whatever the chart gets later. Without one it gets that of the chart and follows it, until
   * datafeed and symbol of the chart have both changed since the main one last had its bars, in one call or in two and in any
   * order. Then it has failed and has no prices, because from the new
   * one the same name can be another company, until `reload` or until the chart is back at the old one.
   */
  loadSymbol(rules: OtherSymbolRules, symbol: string, datafeed?: Datafeed): OtherSymbol;
  /** The one that the chart has now, for example to find its name in a list of yours. */
  datafeed(): Datafeed;
  /**
   * For what belongs to the symbol, such as a request: its signal aborts as soon as the chart has another one, before
   * `watch` tells of it, and when the chart is destroyed. The same for all modules of a chart. Ask for it when something
   * begins and do not keep it. After the module has left, it is aborted already.
   */
  scope(): Owner;
  redraw(): void;
  /**
   * Brings times and prices into the plot, and 'latest' the last bar. `rules` is `places` of `@candlespan/core/places`. True once a frame shows the times. What is in the plot already
   * stays where it is. The rest comes to the middle, and gets narrower bars only if it does not fit. A time stands at the bar
   * that has it, and right of the last one where `future` of a layer says, or else at the last one. With `fills` the times take the whole plot, as far as the
   * zoom goes, and `rightBars` places stay free after the last bar, as many as in `view` if there is no `to`. For a time before the first bar it loads up to
   * `pages` of older ones, 5 without that. `low` and `high` make the range of the prices larger if they have to,
   * one frame after the times, and only where a trader can scale the prices. Hidden from the start, the chart answers once it is seen.
   *
   * False, and no time has moved, but with `fills` as much as fits is shown: it is out of reach or does not fit, there is no picture, something is held, or while it
   * loads somebody calls `show` again, chooses another symbol or interval, reloads, or moves the chart.
   */
  show(
    rules: PlaceRules,
    place:
      | 'latest'
      | {
          readonly from?: number | undefined;
          readonly to?: number | undefined;
          readonly low?: number | undefined;
          readonly high?: number | undefined;
          readonly pages?: number | undefined;
          readonly fills?: boolean | undefined;
          readonly rightBars?: number | undefined;
        },
  ): Promise<boolean>;
  /**
   * One thing is selected per chart. `lost` is called when something else is, a click or a tap finds nothing, or with
   * Escape. Returns what gives it back.
   */
  takeSelection(lost: () => void): () => void;
  /** Asked before the keys of the chart, while the chart has the focus. True: it was for you. The newest is asked first. */
  addKeys(listener: (event: KeyboardEvent) => boolean): () => void;
  /**
   * Every press in the plot of the main pane goes to these rules, `pointInput` of `@candlespan/core/point-input` for example, and
   * nothing under the pointer gets it. One module at a time, the newest. Ends with Escape and with another symbol.
   */
  takeInput(rules: InputRules): TakenInput;
  /**
   * Its part of the menus that open with a right click, a finger that rests, and the menu key. Without `contextMenu` of
   * `@candlespan/context-menu` nobody asks for it. Returns its removal. That module gives what opens the menus.
   */
  addMenu(part: MenuPart | MenuRules): () => void;
  /** Counts until the module leaves. A theme that cannot be painted is a failure of the module. */
  setTheme(theme: Theme): void;
  /** Throws for a theme that cannot be painted, so a module that gets themes from others can keep the old one. */
  checkTheme(theme: Theme): void;
  /** Counts until the module leaves. */
  setLanguage(language: Language): void;
  /**
   * Counts until the module leaves. If several do it, the last one in the list counts, as with themes. Null: takes it
   * back.
   */
  setType(type: ChartType | null): void;
  /** As `setType`. A whole setting: what is missing is not taken from another module. */
  setScale(setting: ScaleSetting | null): void;
  /**
   * Lies over the options of the page until the module leaves. As `setType`: the last one in the list counts, with its
   * whole object. The `timezone` can also be 'exchange', that of the symbol.
   */
  setOptions(over: OptionsOver | null): void;
  /**
   * Calls it now, and after every change of what the page has for these. The `theme` is the one without the colors of the
   * trader. What a listener answers with `setOptions` is in the same frame as the change.
   */
  watchOptions(listener: (page: OptionsOver & { readonly theme: Theme }) => void): void;
  /** In the language of the chart. */
  text(english: string, values?: Record<string, string | number>): string;
  /**
   * Shows a text above the prices, where "volume: error" stands, also without a legend, without bars and while nothing
   * can be drawn. For what a trader has to know in any case. Each module has one, `null` takes it away.
   */
  notice(text: string | null): void;
  /** Reaches `onError`, and the module goes on. */
  reportError(error: unknown): void;
  /** For a module of several charts: the crosshair of the others, a frame, and one row for all. `rules` is `links` of `@candlespan/core/links`. */
  link(rules: LinkRules): ChartLink;
  /** For modules that serve all others, such as the form "Settings", or several charts. */
  readonly whole: WholeChart;
}

export interface Pane {
  /** Returns its removal. */
  addLayer(layer: Layer): () => void;
  /**
   * An element that the chart moves, and hides when there is no picture or `place` gives null. `place` returns its top
   * left corner in CSS pixels of the pane. Also asked when only the crosshair moved. Returns its removal.
   */
  addElement(
    element: HTMLElement,
    place: (
      frame: Frame,
      crosshair: { readonly y: number; readonly value: number } | null,
    ) => { x: number; y: number } | null,
  ): () => void;
  /** As on the axis of this pane. In the main one a price, also while the axis shows percentages. */
  format(value: number): string;
  /** Does nothing on the main pane. */
  remove(): void;
}

/**
 * The chart calls these functions while it draws a frame and does not wait for them. A layer that calculates its values
 * elsewhere, for example in a worker or on a server, starts that in `update` and calls `redraw` when it has the new ones.
 * Until then it draws an old value only at a bar that is as it was when the value was made, with all the bars before it that
 * the calculation had. At a bar that has changed since, nothing, and after another `symbol` or `interval` nothing at all. An
 * async function that rejects is a failure of the module, as if it had thrown.
 */
export interface Layer {
  /**
   * Below or above the candles. 'front' is above all layers with 'above', whatever the order of the modules is, with its
   * shapes and with its labels on the axis. It is for what no other module may cover. Default 'above'.
   */
  readonly order?: 'below' | 'above' | 'front' | undefined;
  /** How many bars it needs before the first visible one. */
  readonly history?: number | undefined;
  /**
   * Whether it still needs a bar from before `time`, apart from its `history`: the start of a line, or the first bar of a sum. Asked
   * before a chart with very many bars lets the oldest ones go, which it does not do then.
   */
  needsBefore?(time: number): boolean;
  /**
   * When a place right of the last bar begins, in Unix milliseconds UTC. `index` counts on from the bars, so the first one is
   * `bars.length`. With it the time axis and the crosshair go on there, with a `≈` in front of the time. The first layer that has it is asked.
   */
  readonly future?: ((index: number) => number) | undefined;
  update?(data: {
    bars: readonly Bar[];
    symbol: SymbolInfo;
    complete: boolean;
    /** Of these bars. */
    interval: Interval;
    /**
     * How many milliseconds the oldest change in this frame has waited to be drawn. Long after a time without frames: a
     * hidden page, a chart without a size.
     */
    waited: number;
    /** All bars before this index are the same objects as at the last update of this layer. Missing: anything can have changed. */
    changedFrom?: number | undefined;
  }): void;
  range?(from: number, to: number): { min: number; max: number } | null;
  draw(painter: Painter, frame: Frame): void;
  /** From `legendRows` of `@candlespan/core/legend-rows`, which draws the rows. */
  legend?: LegendRows | undefined;
  /**
   * Asked with the frame drawn last. All that is in reach, not only the nearest one. In the list "Several things here" they
   * stand in this order, those of the front layer first.
   */
  hit?(at: PointerAt, frame: Frame): Hit | readonly Hit[] | null;
  /**
   * The layer draws in the prices of another symbol. In the main pane the chart writes percentages then, and `y`, `value` and
   * `axisLabel` take these prices, each where its percentage stands. It is not drawn while there is none.
   */
  readonly other?: OtherPrices | undefined;
}

/**
 * What stands in the place of the candles. It draws, and changes no price of the chart. `range` of its layer counts, as
 * that of every layer.
 */
export interface ChartType {
  /** For `ChartState.chartType`. */
  readonly id: string;
  /** English, translated like `text`. */
  readonly name: string;
  /** Its shapes stand at values that are no prices of their bar, as in Heikin-Ashi. The legend names it then. */
  readonly derived?: boolean | undefined;
  /** Without `order`, `hit` and `other`. */
  readonly layer: Layer;
}

/** Where a pointer is, in CSS pixels from the top left of the pane. */
export interface PointerAt {
  readonly x: number;
  readonly y: number;
  /** At this height. Outside of the pane it is the one at its edge. */
  readonly value: number;
  /** Up to this distance something is under the pointer. Larger for a finger. */
  readonly reach: number;
  readonly touch: boolean;
  /** The bar at this place, as `Frame.index`. Outside of the pane it is the one at its edge. */
  readonly index: number;
  /** The keys that are held. `ctrl` is Cmd on a Mac. */
  readonly shift: boolean;
  readonly ctrl: boolean;
  readonly alt: boolean;
}

/**
 * Everything but `distance` is optional. A hit without `drag` leaves a drag to the chart. With a finger such a hit counts
 * within 12 px, unless it is `guarded` or stands beside one that is. One that has only `menu` or `items` comes after all
 * others, and is not there for a press, a drag, the cursor and the list.
 */
export interface Hit {
  /** In CSS pixels, 0 for something under the pointer itself. */
  readonly distance: number;
  /** Default: 'ns-resize' with `drag`, else 'pointer' with `press`. */
  readonly cursor?: string | undefined;
  /** For the list "Several things here", translated by the module. Without it the hit is not in the list. */
  readonly title?: string | undefined;
  /** Path data of an SVG, 24 by 24. */
  readonly icon?: string | undefined;
  /**
   * The trader has chosen it: from the list, or with a press while nothing `guarded` was in reach. It gets a drag when
   * several are in reach. Not for something that is selected only because it is new.
   */
  readonly selected?: boolean | undefined;
  /** The point is on something that covers the plot, such as a label: this hit wins alone. */
  readonly covers?: boolean | undefined;
  /** Only the inside of a shape: counts when nothing else is in reach, and cannot be dragged. */
  readonly inside?: boolean | undefined;
  /**
   * Must not be moved by mistake. With another hit in reach a press opens this list, `hitList` of `@candlespan/core/hit-list`, and a
   * drag moves only the one that is `selected`. Of several lists that of the front one opens.
   */
  readonly guarded?: HitList | undefined;
  /** at: where the press went down. */
  press?(at: PointerAt): void;
  /** at: where the press went down, before the first few pixels. */
  drag?(at: PointerAt): Hold;
  /**
   * Right click, or a finger that has rested for 500 ms when it goes up. True: it is yours, so the browser shows no menu and
   * the finger does not press. Else the next hit in reach is asked.
   */
  menu?(at: PointerAt): boolean;
  /**
   * For the menu of `@candlespan/context-menu`, which opens if `menu` has not taken it. `title` stands above them, and once it is
   * undefined the menu closes. 'row': those of the buttons that the layer has in its row of the legend.
   */
  readonly items?: 'row' | ((at: PointerAt) => readonly ContextItem[]) | undefined;
}

/** Asks the trader which one of several things is meant. `@candlespan/core/hit-list` has one. */
export interface HitList {
  /** Null: nothing opens. In any case nothing is pressed without `pick`. */
  open(question: HitQuestion): OpenHitList | null;
}

export interface HitQuestion {
  /** All in reach that have a title. One whose `title` is undefined by now has gone. */
  readonly hits: readonly Pick<Hit, 'title' | 'icon'>[];
  /** Where the press was. */
  readonly at: PointerAt;
  /** In the language of the chart. */
  text(english: string): string;
  /** The trader means the hit at this place in `hits`. Close the list first. */
  pick(hit: number): void;
  /** The list is closed, by itself or by the chart. True: the chart gets the focus. */
  closed(focus: boolean): void;
}

export interface OpenHitList {
  /** Stands in the pane, like one of `Pane.addElement`. */
  readonly element: HTMLElement;
  place(frame: Frame): { x: number; y: number } | null;
  /** After every frame, when a title can be another one. */
  refresh(): void;
  /** With another symbol, for example. */
  close(): void;
}

/**
 * The chart owns the drag, and its price scale stands still. `drag` gets the point of the press, so a module can keep its
 * distance to the line and nothing jumps. Exactly one of `release` and `cancel` ends it.
 */
export interface Hold {
  move(at: PointerAt): void;
  /**
   * The place that counts is the one of the last move. `edge`: that one or this one is at the upper or lower end of the
   * pane, or beyond it.
   */
  release(at: PointerAt & { readonly edge: boolean }): void;
  cancel(reason: string): void;
}

export interface Frame {
  readonly bars: readonly Bar[];
  /** Index of the first visible bar. */
  readonly from: number;
  /** Index of the last visible bar. */
  readonly to: number;
  /** Of the pane, in CSS pixels, like everything below. */
  readonly width: number;
  readonly height: number;
  /** How much of it the legend covers at the top, 0 without one. */
  readonly legendHeight: number;
  readonly barWidth: number;
  /** Of a candle. */
  readonly bodyWidth: number;
  /** Of a wick, in CSS pixels, a whole number of device pixels. 0 if the page has `candles: { wicks: false }`. */
  readonly wickWidth: number;
  readonly theme: Theme;
  /** Center of a bar. */
  x(index: number): number;
  y(value: number): number;
  /** The opposite of `y()`. */
  value(y: number): number;
  /** The bar at a place, a whole number. It can lie right of the last bar or left of the first one. */
  index(x: number): number;
}

/** Takes CSS pixels from the top left of the pane, and draws nothing outside of it. `opacity` is 0 to 1, default 1. */
export interface Painter {
  rect(x: number, y: number, width: number, height: number, color: string, opacity?: number): void;
  /** `points` are x0, y0, x1, y1, ... */
  line(points: ArrayLike<number>, width: number, color: string, opacity?: number): void;
  /**
   * The area between two lines with as many points, each x0, y0, x1, y1, ... Both have the same x at each point, and x
   * goes in one direction. A point that is not finite in one of them leaves a gap. Where they cross, it goes on on the
   * other side. Its edge is not smoothed, so draw a line on it. `fade` lets it end softly: at the height `full` it has its
   * opacity, at `none` it is gone.
   */
  fill(
    one: ArrayLike<number>,
    other: ArrayLike<number>,
    color: string,
    opacity?: number,
    fade?: { readonly full: number; readonly none: number },
  ): void;
  /**
   * A label at a value of the axis, with a border in this color. The text is shown as it is. A value outside of the pane
   * has no label. Where labels meet, only the one on top has a text: the later one, or the last price.
   */
  axisLabel(value: number, text: string, color: string): void;
  /** Above all shapes and candles, cut off at the pane. `y` is its middle, and `x` its left end or what `align` says. */
  text(x: number, y: number, text: string, look: TextLook): void;
}

export interface TextLook {
  readonly color: string;
  /** In CSS pixels, default 12. */
  readonly size?: number | undefined;
  readonly align?: 'left' | 'center' | 'right' | undefined;
  /** Lies behind it, a little translucent, so that it can be read over candles. */
  readonly background?: string | undefined;
}
