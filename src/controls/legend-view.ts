import type { Layer, LegendRow, LegendRows } from '../module-types.ts';
import type { Language, Readout, Theme } from '../types.ts';

/** Of the text from the edge of the plot, and of what is behind the text from the text. In CSS pixels. */
export const LEFT = 12;
export const PADDING = 4;

/** For a text on the candles: a soft edge parts the two. The chart takes it away for paper, where it is a box over the word before. */
export const outlined = (surface: string) =>
  `var(--candlespan-outline, 0 0 3px ${surface}, 0 0 3px ${surface}, 0 0 6px ${surface})`;

const isShown = ({ offsetHeight, style }: HTMLElement) => offsetHeight > 0 && style.visibility !== 'hidden';

/** Where the lowest of those that are seen ends, in the element around them. 0 without one. */
export const shownBottom = (elements: readonly HTMLElement[]) => bottomOf(elements.filter(isShown));
export const bottomOf = (elements: readonly HTMLElement[]) =>
  Math.max(0, ...elements.map(({ offsetTop, offsetHeight }) => offsetTop + offsetHeight));

/** A row of a layer. */
export interface PaneRow extends LegendRow {
  readonly layer: Layer;
  readonly view: LegendViewRules;
}

export interface PaneRows {
  readonly top: number; // CSS pixels from the top of the chart
  readonly height: number;
  readonly rows: readonly PaneRow[];
}

/** What the legends of all panes have in common. */
export interface LegendLook {
  readonly width: number; // of the chart, in CSS pixels
  readonly height: number;
  readonly axisWidth: number; // that stays free at the right of the main pane
  readonly plot: number; // width without the real axis: a price that ends farther right has lost digits, or lies over other ones
  readonly hasAbout: boolean; // in front of the prices
  readonly background: string; // behind the prices and the rows below them, empty for none
  readonly paneBackground: string; // behind the rows of the other panes: a line through a number could be read as a minus
  readonly surface: string; // behind what has to be read in any case, solid
}

/** What the rows are painted and written with. */
export interface RowsPaint {
  readonly theme: Theme;
  readonly noteLine: string; // under a quiet note
  readonly language: Language;
}

/** The parts of the chart around the rows. */
export interface LegendParts {
  readonly root: HTMLElement;
  readonly header: HTMLElement; // with the prices, at the top of the main pane
}

/** What a screen reader hears when it comes: it is news if no text before was about the same thing with the same note. */
export interface Said {
  readonly about: unknown;
  readonly note?: string | undefined;
  readonly text: string;
}

/** The rows of all layers of one chart, on the page. The chart itself writes the prices, its messages and what the picture is. */
export interface LegendView {
  /** Of the main pane: they stand in it, or in the line. */
  readonly main: readonly HTMLElement[];
  /** The one line for the rows that a trader has chosen. */
  readonly line: HTMLElement;
  readonly said: readonly Said[];
  /** All texts, to tell a change. */
  readonly written: unknown;
  /**
   * Takes over other rows, before anything of the chart is changed. False: that has given the focus away, which runs code
   * of the page, and by now newer ones are shown.
   */
  take(panes: readonly PaneRows[], look: LegendLook, paint: RowsPaint): boolean;
  /** Puts them on the page: those of the main pane into `box`, behind the notes of the chart. */
  place(box: HTMLElement, notes: readonly HTMLElement[]): void;
  /** Once the header has its size: hides what would be cut. */
  finish(): void;
  /** CSS pixels at the top of each pane below the main one that its rows cover. */
  heights(): number[];
  /** Null: the mouse is not here. */
  hover(point: { readonly clientX: number; readonly clientY: number } | null): void;
  destroy(): void;
}

/** What `legendRows` brings to the chart. */
export interface LegendViewRules extends Readonly<LegendRows['view']> {
  create(parts: LegendParts): LegendView;
  /** For `onReadout`. */
  read(panes: readonly PaneRows[], language: Language): Pick<Readout, 'rows' | 'notices'>;
}

/** What `LegendRows` is inside. */
export interface RowsWithView extends LegendRows {
  readonly view: LegendViewRules;
}
