import type { SavedChart } from './module-apis.ts';
import type { OURS } from './ours.ts';
import type { ModuleTable } from './settings-types.ts';

/**
 * Whether the trader has nothing yet that a change of this chart would go into. Undefined: that is not known yet, and `later` is called once
 * it can be.
 */
export type IsNewChart = (later: () => void) => boolean | undefined;

/** What concerns a chart as a whole. All of it ends when the module leaves. */
export interface WholeChart {
  readonly settings: {
    /**
     * Calls it now, and when another module with settings comes or goes. Those that a form can show, in the order of `modules`. A
     * module that stays has the same object.
     */
    watchTables(listener: (tables: readonly ModuleTable[]) => void): void;
  };
  /**
   * Changes several charts in `run`. `onChange` of each one is called after that, once and with its newest state, so no page ever sees
   * two symbols. Several of these can be inside each other: then after the outermost one.
   */
  hold(run: () => void): void;
  /** All that a trader has set in this chart, for a module that keeps it. */
  readonly saving: {
    readonly now: SavedChart;
    /** In place of all that was set, as `chart.open`. No listener of `watch` hears of it. */
    open(saved: SavedChart): void;
    /**
     * After each change of the trader, with what it was before. Then `onSave` of the page is no longer called. If the listener throws, the
     * change comes again with the next one. Only the module that has begun last is told, and after it the one before. Without `isNew` nobody knows, so nothing that is
     * only for a new chart comes to it.
     */
    watch(listener: (saved: SavedChart, before: SavedChart) => void, isNew?: IsNewChart): void;
    /** What the module that watches has given. Undefined: none watches, and `onSave` of the page is told. */
    readonly isNew: IsNewChart | undefined;
  };
  /** A page hears of a change right now. What it changes meanwhile should reach no other chart, or two pages answer each other for ever. */
  readonly isTelling: boolean;
  /**
   * Calls it at once, or when the outermost `hold` is over, and then once however often it was asked for. For what tells the page something
   * of its own. Not called once the module has left, except for what its cleanup has asked for.
   */
  afterHold(run: () => void): void;
}

export interface CrosshairAt {
  /** The bar. From `bars.length` on it is a place right of the last one. */
  readonly index: number;
  /** At its height in the main pane. Null: it is in another pane, or there should be no line at a price. */
  readonly price: number | null;
}

/** Connects a chart with others. Nobody can write it: `@candlespan/core/links` has `links`. */
export interface LinkRules {
  readonly [OURS]: 'links';
}

/** What one of several charts on a page can do for the others. All of it ends when the module leaves. */
export interface ChartLink {
  /** Where the pointer or the keys of this chart have the crosshair, and one that comes from another chart. */
  readonly crosshair: LinkedCrosshair;
  /**
   * Calls it when somebody works on this chart: a press, an input, or a key that did something, in the chart, its row, its dock, beside or
   * over it. Not for a pointer that only passes, nor for the Tab key. What it returns is called once it is known to be one: of a key
   * that is later, and meanwhile somebody can have pressed another chart.
   */
  watchUse(listener: () => () => void): void;
  /** A frame around the chart, for the one of several that somebody works on. */
  mark(isOn: boolean): void;
  /**
   * Puts the row and the dock into an element of the page, for example one above several charts. There the buttons stand in one line if
   * the element is narrow. `isShown` false: they are hidden there. Null: back to the chart.
   */
  placeRow(element: HTMLElement | null, isShown?: boolean): void;
}

export interface LinkedCrosshair {
  /** Calls it after the frame that shows another place, null for none. Never with what `show` has shown. */
  watch(listener: (at: CrosshairAt | null) => void): void;
  /**
   * Shows it here too, until null, and takes away what a finger has left here. It scrolls nothing, and elements that modules place by the
   * crosshair do not see it. A pointer in this chart comes first.
   */
  show(at: CrosshairAt | null): void;
}
