import type { Clock } from '../../clock.ts';
import type { Mark, PaneColors } from './messages.ts';
import type { MonacoEvents } from './monaco-frame.ts';
import type { ShownSource, TextPane, TextPaneEvents } from './text-pane.ts';

/** Milliseconds without a key before Monaco takes the place of the plain field. */
const QUIET = 1000;
/** After this Monaco will not come. Milliseconds. */
const TOO_LATE = 30_000;

type Visible = TextPane & { readonly element: HTMLElement };

export interface FieldParts {
  readonly clock: Clock;
  plain(events: TextPaneEvents): Visible & { readonly field: HTMLElement & { readonly selectionStart?: number } };
  /** null: not in this place, or not on this device. */
  large: ((events: MonacoEvents) => Visible) | null;
  hasFocus(element: HTMLElement): boolean;
  /** Monaco stands there, or has gone. */
  switched(large: boolean): void;
  report(error: unknown): void;
}

/** The plain field at once, and Monaco in its place as soon as that is loaded. Text and cursor move over. */
export function changingField(parts: FieldParts, events: TextPaneEvents): TextPane {
  const { clock, report } = parts;
  let source: ShownSource = { textId: -1, text: '', label: '', cursor: 0 };
  let marks: readonly Mark[] = [];
  let endWait = () => {};
  let large: Visible | undefined;
  let isLarge = false;
  let waitsForQuiet = false;
  let typedAt = -Infinity;

  const own: TextPaneEvents = {
    changed(textId, text) {
      if (textId === source.textId) {
        source = { ...source, text };
      }
      typedAt = clock.now();
      if (waitsForQuiet) {
        waitForQuiet();
      }
      events.changed(textId, text);
    },
    checked: events.checked,
    save: events.save,
  };
  const plain = parts.plain(own);
  const current = () => (isLarge ? large! : plain);

  const begin = (pane: TextPane) => {
    pane.show(source);
    pane.mark(marks);
  };
  const change = () => {
    waitsForQuiet = false;
    const focused = parts.hasFocus(plain.field);
    source = { ...source, cursor: plain.field.selectionStart ?? 0 };
    isLarge = true;
    begin(large!);
    large!.element.style.visibility = 'inherit';
    plain.element.style.display = 'none';
    if (focused) {
      large!.focus();
    }
    parts.switched(true);
  };
  const waitForQuiet = () => {
    endWait();
    waitsForQuiet = true;
    endWait = clock.after(Math.max(0, typedAt + QUIET - clock.now()), change);
  };
  const giveUp = (reason: string) => {
    endWait();
    waitsForQuiet = false;
    report(new Error(`scriptEditor: the plain field stays, because ${reason}`));
    large?.close();
    large = undefined;
    if (!isLarge) {
      return;
    }
    isLarge = false;
    plain.element.style.display = 'flex';
    begin(plain);
    parts.switched(false);
  };

  try {
    large = parts.large?.({
      ...own,
      // The browser can load the frame anew, for example in another window. Then it has no text.
      opened: () => (isLarge ? begin(large!) : waitForQuiet()),
      failed: giveUp,
    });
    if (large) {
      large.element.style.visibility = 'hidden';
      endWait = clock.after(TOO_LATE, () => giveUp('nothing came from the file of "monaco"'));
    }
  } catch (error) {
    report(error);
  }

  return {
    show(next) {
      // A text area has no other line ends, and Monaco would count them as two characters.
      source = { ...next, text: next.text.replaceAll('\r\n', '\n') };
      marks = [];
      begin(current());
    },
    mark(next) {
      marks = next;
      current().mark(next);
    },
    goTo: (line, column) => current().goTo(line, column),
    insert: (text, also) => current().insert(text, also),
    focus: () => current().focus(),
    color: (colors: PaneColors, dark) => large?.color(colors, dark),
    close() {
      endWait();
      large?.close();
      plain.close();
    },
  };
}
