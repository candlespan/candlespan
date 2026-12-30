import type { OURS } from './ours.ts';

/** Where a menu opens. */
export interface MenuPlace {
  /** `plot` and `price-axis` belong to the main pane, `pane` and `pane-axis` to those below it. */
  readonly area: 'plot' | 'pane' | 'price-axis' | 'pane-axis' | 'time-axis';
  /** At this height, a whole number of ticks. Null where the main pane is not, and without a picture. */
  readonly price: number | null;
  /** Of the bar at this place, in Unix milliseconds UTC. Null where no bar is. */
  readonly time: number | null;
}

/** Something that can be done. All texts are in the language of the chart. */
export interface ContextItem {
  /** For who changes a menu, and different from the others of its group. */
  readonly key: string;
  readonly label: string;
  /** Path data of an SVG of lines, drawn in a square of `box`, 24 without that. */
  readonly icon?: string | undefined;
  readonly box?: 16 | 24 | undefined;
  /** A 'toggle' is on or off by itself, 'one' takes the choice from the others of its group. */
  readonly choice?: { readonly is: 'toggle' | 'one'; readonly on: boolean } | undefined;
  /** Why it cannot be done now. The item stays, and nobody can press it. */
  readonly off?: string | undefined;
  /** Stands under the label. */
  readonly note?: string | undefined;
  /** The menu is closed by then. It acts on what the menu was opened for, or does nothing if that is not there any more. */
  run(): void;
}

/** Items between two lines. */
export interface MenuGroup {
  /** Stands above them. */
  readonly title?: string | undefined;
  /**
   * What they are about: orders, the price at this height, what the chart shows, or settings. The menu has them in this order, and
   * those of several modules about the same thing stand together. Default 'price'.
   */
  readonly about?: 'orders' | 'price' | 'view' | 'settings' | undefined;
  readonly items: readonly ContextItem[];
}

/** A menu that is about to open. */
export interface ContextMenu {
  readonly place: MenuPlace;
  /** Of what the menu is about. Undefined: nothing lies there, and it is about the chart. */
  readonly title?: string | undefined;
  readonly groups: readonly MenuGroup[];
  /** Where it opens, as of an event. For a menu that stands in the page. */
  readonly clientX: number;
  readonly clientY: number;
}

/** What a module has to do with the menus. */
export interface MenuPart {
  /** Its items for a place where nothing lies. Null: none. A thing brings its own, with `items` of its `Hit`. */
  items?(place: MenuPlace): MenuGroup | null;
  /** What is selected, for a menu that a key opens: a key has no place. Null: nothing of this module is. */
  selected?(): MenuGroup | null;
  /** What becomes of a menu before it opens, the later modules last. An empty list: it does not open, and the module can show its own. */
  change?(menu: ContextMenu): readonly MenuGroup[];
}

/** What opens the menus. Nobody can write it: `contextMenu` of `@candlespan/context-menu` has it. */
export interface MenuRules {
  readonly [OURS]: 'menus';
}
