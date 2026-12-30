import type { Edit, Mark, PaneColors } from './messages.ts';

/** A text in the editor. */
export interface ShownSource {
  /** Another number for each text. All that a pane tells brings it back, so a late change goes to its own script. */
  readonly textId: number;
  readonly text: string;
  /** The name of the script, for screen readers. */
  readonly label: string;
  /** Where the cursor stands, counted in characters. */
  readonly cursor: number;
}

/** The field with the text: a plain one, or Monaco in its frame. Nothing else of the editor knows which one is there. */
export interface TextPane {
  /** Begins a new text, with an undo of its own. */
  show(source: ShownSource): void;
  mark(marks: readonly Mark[]): void;
  goTo(line: number, column: number | null): void;
  /** At the cursor, over what is selected. `also`: a second place, such as an import. */
  insert(text: string, also: Edit | null): void;
  focus(): void;
  color(colors: PaneColors, dark: boolean): void;
  close(): void;
}

export interface TextPaneEvents {
  changed(textId: number, text: string): void;
  /** Mistakes that were found without a run. Never from the plain field. */
  checked(textId: number, marks: readonly Mark[]): void;
  /** By the keyboard. */
  save(textId: number, text: string): void;
}
