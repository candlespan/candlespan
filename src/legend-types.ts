import type { OURS } from './ours.ts';

/** What `legendRows` of `@candlespan/core/legend-rows` makes out of a function. */
export interface LegendRows {
  /** Null for no row. */
  (index: number): LegendRow | null;
  /** How rows are drawn. The chart itself does not know it. */
  readonly view: { readonly [OURS]: 'legend-rows' };
}

export interface LegendRow {
  /**
   * What the row is about, when its label can change, as in "SMA 20". With the same key as before it keeps its buttons,
   * and the one with the focus keeps that. It counts within one layer: that of another one is another row, also with the
   * same key. Default: the label.
   */
  key?: string | undefined;
  /**
   * Shows the row also in a chart with `legend: false` or `legend: { modules: false }`. For what a trader has to know in
   * any case, for example that a line is missing because it could not be calculated. In a pane that is too low for it, it
   * is hidden like any other row. In the main pane it has a line of its own, and rows without it share one. Default `false`.
   */
  always?: boolean | undefined;
  label: string;
  /**
   * `late`: it is not of the newest prices yet. It is paler, with a dotted line, and a screen reader says so. `extra`: in a
   * chart that is too narrow for all rows of the line, this value goes first. The list behind the button has it.
   */
  values: { text: string; color: string; late?: boolean | undefined; extra?: boolean | undefined }[];
  /**
   * Stands behind the values, in the language of the chart. An `error` is spoken once when it comes, and its row has a
   * line of its own. A `quiet` one is never spoken: for what is no news, such as what the chart is waiting for.
   */
  note?: { readonly text: string; readonly kind: 'quiet' | 'error' } | undefined;
  /**
   * Buttons in the row, in the main pane in the list behind the button at the end of the rows. `run` gets a button to
   * give the focus back to: the one that was pressed, or for `settings` in the list the one that has opened it. The chart
   * already ignores a held Enter, and the second tap of a double tap when the first one has put another button under the
   * finger. A row with 'again' or 'undo' always shows its buttons, not only under the mouse, and has a line of its own.
   * 'undo' shows its label as a word. All of them are in the menu of `@candlespan/context-menu`, and 'hide' is only there.
   */
  actions?:
    | {
        icon: 'settings' | 'edit' | 'hide' | 'show' | 'remove' | 'again' | 'undo';
        label: string;
        run(button: HTMLElement): void;
      }[]
    | undefined;
  /** The mouse or the focus has come to the row, or both have left it: one that goes by itself waits for that. */
  onHeld?: ((isHeld: boolean) => void) | undefined;
}
