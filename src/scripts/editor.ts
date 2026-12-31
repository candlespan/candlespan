import { systemClock } from '../clock.ts';
import { isElement } from '../controls/place.ts';
import type { PartsInChart } from '../indicators/source.ts';
import type { ChartModule } from '../module-types.ts';
import { because } from '../tell-page.ts';
import type { OpenedEditor } from './editor/open-editor.ts';
import type { ScriptFile } from './files.ts';
import type { ScriptId, Scripts } from './types.ts';

export type { ChartModule } from '../module-types.ts';
export type { ScriptFile } from './files.ts';
export type { ScriptId } from './types.ts';

export interface ScriptEditorOptions {
  /** From `scripts(…)`, with `unsent` and a `storage` that can save. Without them nobody can write. */
  readonly scripts: Scripts;
  /**
   * Where you serve `index.html` of the large editor, on the origin of your page. It has completion, and marks mistakes while one types.
   * It is loaded when an editor is opened, and never on a phone. Without it, and until it is there, the text field is a plain one.
   */
  monaco?: string | undefined;
  /** 'side': beside the chart, or below a narrow one. Or an element of the page, which says how large it is. Default 'side'. */
  place?: 'side' | HTMLElement | undefined;
  /**
   * Texts that a trader can begin with, in place of ours. A new script has the first one, and the others are in the list below "Examples".
   * Each has to work: they run when the trader presses the button.
   */
  examples?: readonly string[] | undefined;
  /** In place of a download, for an app: its WebView often does nothing with one. */
  onExport?: ((file: ScriptFile) => void) | undefined;
}

export interface ScriptEditorApi {
  /** The script that is open. null: none, or the editor is still loading. */
  readonly now: ScriptId | null;
  /** Also while it is still loading. */
  readonly isOpen: boolean;
  /** Calls it now, and after every change of `now` or `isOpen`, whoever made it. For a `place` that your page shows and hides. Returns the end of it. */
  watch(listener: () => void): () => void;
  /**
   * Without an id a new script, or the new one that is not saved yet. A script with an `author` is opened as a copy, which belongs to the
   * trader. Throws for one that is not loaded, or has no `source`.
   */
  open(id?: ScriptId): void;
  /** A text that is not saved stays in `scripts.state.unsaved`, and comes back with `open`. */
  close(): void;
}

/**
 * Where a trader writes scripts. Nothing of the editor is loaded before the first `open`: build your page so
 * that `import()` stays a file of its own. Experimental: until 1.0 every release can change it. Throws for a wrong option.
 */
export function scriptEditor(options: ScriptEditorOptions): ChartModule<'scriptEditor', ScriptEditorApi> {
  const { scripts, monaco, place = 'side', onExport, examples } = options;
  if (typeof (scripts as Scripts | undefined)?.inChart !== 'function') {
    throw new TypeError('scriptEditor: "scripts" has to be what scripts(…) gives');
  }
  if (monaco !== undefined && (typeof monaco !== 'string' || !monaco)) {
    throw new TypeError('scriptEditor: "monaco" must be the address of a file');
  }
  if (place !== 'side' && !isElement(place)) {
    throw new TypeError('scriptEditor: "place" must be "side" or an element of the page');
  }
  if (onExport !== undefined && typeof onExport !== 'function') {
    throw new TypeError('scriptEditor: "onExport" must be a function');
  }
  if (
    examples !== undefined &&
    !(Array.isArray(examples) && examples.length && examples.every((each) => typeof each === 'string' && each.trim()))
  ) {
    throw new TypeError('scriptEditor: "examples" must be a list of texts, with at least one');
  }
  return {
    name: 'scriptEditor',
    attach(chart) {
      let editor: OpenedEditor | undefined;
      let loading = false;
      /** What the page wants to see once it is loaded. */
      let wanted: { readonly id: ScriptId | undefined } | null = null;
      let isOver = false;
      const listeners = new Set<() => void>();
      const nowOpen = () => editor?.open ?? null;
      const isOpen = () => (editor ? nowOpen() !== null : wanted !== null);
      let told: readonly unknown[] = [false, null];
      const tell = () => {
        const next = [isOpen(), nowOpen()];
        if (next.every((each, i) => each === told[i])) {
          return;
        }
        told = next;
        for (const listener of [...listeners]) {
          if (listeners.has(listener)) {
            listener();
          }
        }
      };

      const load = async () => {
        if (loading) {
          return;
        }
        loading = true;
        try {
          const { openEditor } = await import('./editor/open-editor.ts');
          if (isOver) {
            return;
          }
          editor = openEditor(chart, scripts, { monaco, place, onExport, examples }, systemClock, tell);
          if (wanted) {
            editor.show(wanted.id);
          }
        } catch (cause) {
          if (isOver) {
            return;
          }
          wanted = null;
          chart.notice(chart.text('The editor could not be loaded'));
          chart.reportError(because('scriptEditor: it could not be loaded', cause));
        } finally {
          loading = false;
          if (!isOver) {
            tell();
          }
        }
      };
      /** One without a text for the trader is of the broker, who does not show it. */
      const canShow = (id: ScriptId) => {
        const { scripts: all, unsaved } = scripts.state;
        const script = all.find((each) => each.id === id);
        return script ? script.source !== null : unsaved[id] !== undefined;
      };
      const show = (id?: ScriptId) => {
        chart.notice(null);
        wanted = { id };
        if (editor) {
          editor.show(id);
        } else {
          void load();
        }
        tell();
      };
      // What the menu of the indicators and their rows open.
      let parts: PartsInChart<ScriptId> = {};
      const shut = () => {
        delete parts.open;
        delete parts.canOpen;
      };
      // With another symbol the chart has another scope.
      chart.watch(() => {
        const next = scripts.inChart(chart.scope());
        if (next === parts) {
          return;
        }
        shut();
        parts = next;
        Object.assign(parts, { open: show, canOpen: canShow } satisfies PartsInChart<ScriptId>);
        chart.redraw();
      });
      return {
        api: {
          get now() {
            return nowOpen();
          },
          get isOpen() {
            return isOpen();
          },
          watch(listener) {
            // One of its own for each call, also of the same function.
            const own = () => {
              try {
                listener();
              } catch (cause) {
                chart.reportError(because('a listener of the editor threw', cause));
              }
            };
            listeners.add(own);
            own();
            return () => void listeners.delete(own);
          },
          open(id) {
            const { scripts: all, unsaved } = scripts.state;
            const script = all.find((each) => each.id === id);
            if (id !== undefined && !script && !unsaved[id]) {
              throw new RangeError(`scriptEditor: "${id}" is not loaded`);
            }
            if (script?.source === null) {
              throw new RangeError(`scriptEditor: "${id}" has no "source" to show`);
            }
            show(id);
          },
          close() {
            wanted = null;
            editor?.hide();
            tell();
          },
        },
        cleanup() {
          isOver = true;
          listeners.clear();
          shut();
          editor?.leave();
        },
      };
    },
  };
}
