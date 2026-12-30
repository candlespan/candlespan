import type { ShownSource } from './text-pane.ts';

/** A place in a text, from 1, and what is wrong there. */
export interface Mark {
  readonly line: number;
  readonly column: number | null;
  readonly text: string;
}

/** A text to put in, and where, counted in characters. */
export interface Edit {
  readonly at: number;
  readonly text: string;
}

/** In one message. The first ones say what is wrong, and the panel is no list for hundreds. */
export type MostMarks = 100;

/** By the name of the custom property without `--candlespan-`, as CSS. */
export type PaneColors = Readonly<
  Record<'surface' | 'text' | 'muted-foreground' | 'border' | 'accent' | 'ring' | 'destructive', string>
>;

/**
 * From the page to the frame of Monaco. The number of `open` goes up when one of these messages changes, and a newer frame knows the
 * older ones too, because a broker replaces its files first.
 */
export type ToMonaco =
  /** The answer to 'ready', with the port for all that follows. Monaco reads its words when it starts, so the frame loads it only after this. */
  | {
      readonly type: 'open';
      readonly messages: 1;
      readonly language: string;
      readonly colors: PaneColors;
      readonly dark: boolean;
      /** Of the page, so that they always belong to its library and not to the frame. */
      readonly types: { readonly script: string; readonly globals: string };
    }
  | ({ readonly type: 'show' } & ShownSource)
  | { readonly type: 'mark'; readonly marks: readonly Mark[] }
  | { readonly type: 'go to'; readonly line: number; readonly column: number | null }
  /** At the cursor. `also`: at its place in the text of before, one step of "undo" with it. */
  | { readonly type: 'insert'; readonly text: string; readonly also: Edit | null }
  | { readonly type: 'color'; readonly colors: PaneColors; readonly dark: boolean }
  | { readonly type: 'focus' };

/** It listens. The only message of the frame that goes to the window. */
export interface MonacoReady {
  readonly type: 'ready';
}

/** Through the port. */
export type FromMonaco =
  /** Monaco stands there and waits for a 'show'. */
  | { readonly type: 'opened' }
  | { readonly type: 'changed'; readonly textId: number; readonly text: string }
  /** What TypeScript has found. */
  | { readonly type: 'checked'; readonly textId: number; readonly marks: readonly Mark[] }
  /** Ctrl+S or Cmd+S, with the text, so that nothing has to arrive before it. */
  | { readonly type: 'save'; readonly textId: number; readonly text: string }
  | { readonly type: 'failed'; readonly reason: string };
