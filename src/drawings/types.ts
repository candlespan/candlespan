import type { ControlPlace } from '../controls/place.ts';
import type { LastBar } from '../time/adjusted.ts';
import type { Interval } from '../types.ts';
import type { AnyTool, DrawingTool, DrawingInputValues, ForPoints, DrawingInputValuesOf } from './tools/define.ts';

export interface DrawingPoint {
  /** Of a bar of `interval`, Unix milliseconds UTC. Never a number of a bar: that changes when older bars load. */
  readonly time: number;
  readonly price: number;
  /** The interval it was set on. A daily bar names a day and no moment. */
  readonly interval: Interval;
  /** How far it is on the way to the next bar of `interval`, from 0 up to but not 1. Missing: at its bar. On a longer interval it says nothing. */
  readonly part?: number | undefined;
}

/** As it is saved. Plain JSON. */
export interface StoredDrawing {
  /** 16 random characters, made by us. */
  readonly key: string;
  /** `id` of its `SymbolInfo`. */
  readonly symbolId: string;
  /** `id` of its tool. */
  readonly tool: string;
  readonly points: readonly DrawingPoint[];
  readonly inputs: DrawingInputValues;
  /** It can be selected and not moved, and "Delete all" leaves it. */
  readonly locked?: boolean | undefined;
  /** It is only seen while it is selected. */
  readonly hidden?: boolean | undefined;
  /** On a shorter interval it is only seen while it is selected. Missing: seen on each of them. */
  readonly from?: Interval | undefined;
  /** The same for a longer one. */
  readonly upTo?: Interval | undefined;
  /** The last bar of the chart when it was drawn. By it the chart finds out that a split has changed the prices since. */
  readonly lastBar?: LastBar | undefined;
}

/** A drawing as it was read, or its `key`. It means the one with this key as it is now. */
export type DrawingRef = string | Pick<StoredDrawing, 'key'>;

export interface DrawingsLiveOptions<T extends AnyTool = AnyTool> {
  /** What can be drawn, in this order. A drawing of a tool that is missing here is kept and not shown. */
  available: readonly T[];
  /** A button for each tool, and one at the selected drawing that deletes it. Default `true`. */
  controls?: boolean | undefined;
  /**
   * Of the buttons for the tools. Default 'left': a bar beside the chart, which a trader can fold. Where there is no room for it, as
   * on a phone, it is a menu in the row above the chart, as with 'top'.
   */
  place?: ControlPlace | 'left' | undefined;
  /** A point near the open, high, low or close of its bar takes that price. Ctrl, on a Mac Cmd, turns it around. Default `true`. */
  magnet?: boolean | undefined;
  /** All keys of drawings, but Escape. Default `true`. */
  keyboard?: boolean | undefined;
}
export type DrawingsOptions<T extends AnyTool = AnyTool> = DrawingsLiveOptions<T>;

export interface ShownDrawing {
  readonly drawing: StoredDrawing;
  /** 'Trend line', in the language of the chart. */
  readonly name: string;
  /** 'changed': another price of `lastBar` than when it was drawn, as after a split. 'unknown': that bar is not loaded. */
  readonly prices: 'same' | 'changed' | 'unknown';
}

/** The same object until something changes, so it fits `useSyncExternalStore`. No prices of the market in it. */
export interface DrawingsNow<T extends AnyTool = AnyTool> {
  /** That is being used. */
  readonly tool: T['id'] | null;
  /** Set so far. */
  readonly points: number;
  /** `key` of a drawing. */
  readonly selected: string | null;
  /** Of the symbol, the front one first. */
  readonly drawings: readonly ShownDrawing[];
  /** Of the last 100 changes in this symbol, until the page ends. */
  readonly canUndo: boolean;
  readonly canRedo: boolean;
  /** This chart shows only the selected one, and those that were drawn in it since. It is never saved. */
  readonly allHidden: boolean;
}

/** `interval`: that of the chart if it is missing. */
export type NewPoint = Omit<DrawingPoint, 'interval'> & Partial<Pick<DrawingPoint, 'interval'>>;
export type NewDrawing<T extends AnyTool = AnyTool> =
  T extends DrawingTool<infer Id, infer D, infer N, infer M>
    ? {
        readonly tool: Id;
        readonly points: ForPoints<N, M, NewPoint>;
        readonly inputs?: Partial<DrawingInputValuesOf<D>> | undefined;
      }
    : never;

/** What can be another one in a drawing that is there. */
export interface DrawingChanges<Point = DrawingPoint> {
  readonly points?: readonly Point[] | undefined;
  readonly inputs?: DrawingInputValues | undefined;
  readonly locked?: boolean | undefined;
  readonly hidden?: boolean | undefined;
  /** `null`: on every shorter interval again. */
  readonly from?: Interval | null | undefined;
  /** `null`: on every longer one again. */
  readonly upTo?: Interval | null | undefined;
}

/** Everything that our buttons and keys do. All of it works without them. */
export interface DrawingsApi<T extends AnyTool = AnyTool> {
  readonly now: DrawingsNow<T>;
  /** The panel "Drawings of ACME". It stands in the chart, also with `controls: false`. */
  readonly list: {
    readonly isOpen: boolean;
    open(): void;
    close(): void;
  };
  /** Calls it now, and after every change of `now`. Returns the end of it. */
  watch(listener: () => void): () => void;
  /** Turns a tool on and gives the focus to the chart. Null turns it off. */
  use(tool: T['id'] | null): void;
  /** Ends the one that is being drawn with the points that are set, if its tool has `maxPoints` and they are enough. */
  finish(): void;
  select(drawing: DrawingRef | null): void;
  /**
   * Brings it into the plot, and loads older bars for that. False: they do not reach back so far, or somebody has moved the
   * chart meanwhile. Throws for a drawing that is not there.
   */
  goTo(drawing: DrawingRef): Promise<boolean>;
  /** Throws before the first symbol is known, and for what does not fit the tool. */
  add(drawing: NewDrawing<T>): StoredDrawing;
  /** Changes only what is named, also inside of `inputs`. Throws for a drawing that is not there, and for what does not fit its tool. */
  change(drawing: DrawingRef, changes: DrawingChanges<NewPoint>): void;
  /** The prices of now count as right for it, so `prices` is 'same' again. Throws for a drawing that is not there. */
  keepPrices(drawing: DrawingRef): void;
  /** New ones of its tool begin with its look, its `from` and its `upTo`, not with its words. Not those that `add` makes. */
  useAsDefault(drawing: DrawingRef): void;
  /** A little beside it, and selected. Throws for a drawing that is not there. */
  copy(drawing: DrawingRef): StoredDrawing;
  /** In front of all others of the symbol. The selected one is always seen in front. Throws for a drawing that is not there. */
  toFront(drawing: DrawingRef): void;
  /** Behind them. */
  toBack(drawing: DrawingRef): void;
  /** One that is not there any more is left out. */
  remove(drawing: DrawingRef): void;
  /** All of this symbol but those that are locked, in one step of the undo. It does not ask. */
  removeAll(): void;
  /** All of this symbol, in one step of the undo. A new one is not locked. */
  lockAll(isOn: boolean): void;
  /** Those that are there now, of every symbol, in this chart. Again with `true`: also those that were drawn since. */
  hideAll(isOn: boolean): void;
  /** Selects it and opens our form with its exact prices and times. Null closes the form. Throws for a drawing that is not there. */
  edit(drawing: DrawingRef | null): void;
  /** Knows only drawings. While one is being drawn it takes back its last point. */
  undo(): void;
  redo(): void;
  /** What is missing stays as it is, `undefined` puts an option back to its default. `available` has none. */
  update(options: Partial<DrawingsLiveOptions<T>>): void;
}
