import 'monaco-editor/features/bracketMatching/register.js';
import 'monaco-editor/features/clipboard/register.js';
import 'monaco-editor/features/codicon/register.js';
import 'monaco-editor/features/comment/register.js';
import 'monaco-editor/features/cursorUndo/register.js';
import 'monaco-editor/features/find/register.js';
import 'monaco-editor/features/hover/register.js';
import 'monaco-editor/features/indentation/register.js';
import 'monaco-editor/features/linesOperations/register.js';
import 'monaco-editor/features/multicursor/register.js';
import 'monaco-editor/features/parameterHints/register.js';
import 'monaco-editor/features/snippet/register.js';
import 'monaco-editor/features/unicodeHighlighter/register.js';
import 'monaco-editor/features/unusualLineTerminators/register.js';
import 'monaco-editor/features/wordOperations/register.js';
import 'monaco-editor/features/wordPartOperations/register.js';
// `features/suggest` has no list in this version, only what stands behind the cursor.
import 'monaco-editor/editor/contrib/suggest/browser/suggestController.js';
import 'monaco-editor/languages/definitions/typescript/register.js';
import { editor, KeyCode, KeyMod, MarkerSeverity } from 'monaco-editor/editor/editor.api.js';
import {
  ModuleKind,
  ModuleResolutionKind,
  ScriptTarget,
  typescriptDefaults,
} from 'monaco-editor/languages/features/typescript/register.js';
import EditorWorker from 'monaco-editor/editor/editor.worker.js?worker';
import TypeWorker from 'monaco-editor/languages/features/typescript/ts.worker.js?worker';
import type { FromMonaco, Mark, MostMarks, PaneColors, ToMonaco } from '../src/scripts/editor/messages.ts';
import { hexOf } from './hex-of.ts';

// Vite does not find both by itself.
globalThis.MonacoEnvironment = {
  getWorker: (_, label) => (label === 'typescript' ? new TypeWorker() : new EditorWorker()),
};

const THEME = 'candlespan';
/** Of the marks from a run. Those of TypeScript have another owner. */
const RUN = 'run';
/** More the page does not take. */
const MOST_MARKS: MostMarks = 100;

/** Of the text, from the accents of Ledger. Every other word has the color of the text. */
const rulesOf = (words: string, texts: string, numbers: string, comments: string) => [
  { token: 'keyword', foreground: words },
  { token: 'string', foreground: texts },
  { token: 'number', foreground: numbers },
  { token: 'comment', foreground: comments },
];
const RULES = {
  dark: rulesOf('b39dfa', '8fd3a0', 'f9b851', '9a9ba6'),
  light: rulesOf('5949cb', '1b7a3d', '995300', '606270'),
};

function setTheme(colors: PaneColors, dark: boolean): void {
  const of = (name: keyof PaneColors) => hexOf(colors[name]);
  const surface = of('surface');
  editor.defineTheme(THEME, {
    ...{ base: dark ? 'vs-dark' : 'vs', inherit: true, rules: RULES[dark ? 'dark' : 'light'] },
    colors: {
      ...{ 'editor.background': surface, 'editor.foreground': of('text'), 'editorGutter.background': surface },
      ...{ 'editorLineNumber.foreground': of('muted-foreground'), 'editorLineNumber.activeForeground': of('text') },
      ...{ 'editor.lineHighlightBorder': '#00000000', 'editor.lineHighlightBackground': of('accent') },
      ...{
        'editorCursor.foreground': of('text'),
        focusBorder: of('ring'),
        'editorError.foreground': of('destructive'),
      },
      ...{
        'editorWidget.background': surface,
        'editorWidget.border': of('border'),
        'editorHoverWidget.background': surface,
      },
      ...{ 'editorSuggestWidget.background': surface, 'editorSuggestWidget.selectedBackground': of('accent') },
      ...Object.fromEntries(
        [1, 2, 3, 4, 5, 6].map((depth) => [`editorBracketHighlight.foreground${depth}`, of('text')]),
      ),
    },
  });
  editor.setTheme(THEME);
}

/** What a script has: our types and nothing of a page. TypeScript only reads the text, no code of it runs. */
function setTypes({ script, globals }: { script: string; globals: string }): void {
  typescriptDefaults.setCompilerOptions({
    ...{ noLib: true, types: [], strict: true, noEmit: true, allowNonTsExtensions: true },
    ...{ target: ScriptTarget.ESNext, module: ModuleKind.ESNext, moduleResolution: ModuleResolutionKind.NodeJs },
  });
  typescriptDefaults.setDiagnosticsOptions({ noSuggestionDiagnostics: true });
  typescriptDefaults.setModeConfiguration({
    completionItems: true,
    hovers: true,
    diagnostics: true,
    signatureHelp: true,
  });
  typescriptDefaults.setExtraLibs([
    { content: globals, filePath: 'ts:candlespan/globals.d.ts' },
    { content: script, filePath: 'ts:candlespan/script.d.ts' },
  ]);
}

/** Returns what hears all later messages. */
export function openEditor(
  parent: HTMLElement,
  { colors, dark, types }: Extract<ToMonaco, { type: 'open' }>,
  tell: (message: FromMonaco) => void,
): (message: ToMonaco) => void {
  setTheme(colors, dark);
  setTypes(types);
  // A text can come from a stranger. No link in it goes anywhere, whatever Monaco makes of it.
  editor.registerLinkOpener({ open: () => true });
  const view = editor.create(parent, {
    ...{
      model: null,
      automaticLayout: true,
      links: false,
      contextmenu: false,
      minimap: { enabled: false },
      folding: false,
    },
    ...{ fontSize: 13, lineHeight: 20, tabSize: 2, insertSpaces: true, detectIndentation: false },
    ...{
      glyphMargin: false,
      lineNumbersMinChars: 3,
      lineDecorationsWidth: 8,
      overviewRulerLanes: 0,
      scrollBeyondLastLine: false,
    },
    ...{
      padding: { top: 8, bottom: 8 },
      scrollbar: { verticalScrollbarSize: 8, horizontalScrollbarSize: 8, useShadows: false },
      renderLineHighlight: 'line',
    },
  });
  let textId = -1;
  /** What was sent of this text, as JSON. */
  let checked = '';
  const textOf = () => view.getModel()?.getValue(editor.EndOfLinePreference.LF) ?? '';

  view.onDidChangeModelContent(() => tell({ type: 'changed', textId, text: textOf() }));
  view.addCommand(KeyMod.CtrlCmd | KeyCode.KeyS, () => tell({ type: 'save', textId, text: textOf() }));
  // Tab indents, so somebody without a mouse needs another way out: Escape, and then Tab.
  view.onKeyDown(({ keyCode }) => {
    if (keyCode !== KeyCode.Tab && keyCode !== KeyCode.Shift)
      view.updateOptions({ tabFocusMode: keyCode === KeyCode.Escape });
  });
  view.onDidBlurEditorText(() => view.updateOptions({ tabFocusMode: false }));
  editor.onDidChangeMarkers((changed) => {
    const model = view.getModel();
    if (!model || !changed.some((uri) => String(uri) === String(model.uri))) return;
    const found = editor
      .getModelMarkers({ resource: model.uri })
      .filter(({ owner, severity }) => owner !== RUN && severity === MarkerSeverity.Error);
    // Of a long message the last line is the useful one.
    const marks = found.slice(0, MOST_MARKS).map(({ startLineNumber: line, startColumn: column, message }) => ({
      line,
      column,
      text: message.split('\n').at(-1)!.trim(),
    }));
    // Our own marks of a run come through here too.
    const now = JSON.stringify(marks);
    if (now === checked) return;
    checked = now;
    tell({ type: 'checked', textId, marks });
  });

  const mark = (marks: readonly Mark[]) => {
    const model = view.getModel();
    if (!model) return;
    const lines = model.getLineCount();
    editor.setModelMarkers(
      model,
      RUN,
      marks
        .filter(({ line }) => line <= lines)
        .map(({ line, column, text }) => ({
          ...{ severity: MarkerSeverity.Error, message: text, startLineNumber: line, endLineNumber: line },
          ...{
            startColumn: column ?? model.getLineFirstNonWhitespaceColumn(line),
            endColumn: model.getLineMaxColumn(line),
          },
        })),
    );
  };

  /** The page has given it to the frame. By now the trader can have opened a menu, which would close if the text took it back. */
  const focus = () => {
    if (document.hasFocus()) view.focus();
  };

  return (message) => {
    switch (message.type) {
      case 'show': {
        const before = view.getModel();
        textId = message.textId;
        checked = '';
        // Another model, so the undo of the text before is gone.
        const model = editor.createModel(message.text, 'typescript');
        view.setModel(model);
        before?.dispose();
        view.updateOptions({ ariaLabel: message.label });
        const at = model.getPositionAt(message.cursor);
        view.setPosition(at);
        view.revealPositionInCenterIfOutsideViewport(at);
        return;
      }
      case 'mark':
        return mark(message.marks);
      case 'go to': {
        const at = { lineNumber: message.line, column: message.column ?? 1 };
        view.setPosition(at);
        view.revealPositionInCenterIfOutsideViewport(at);
        return focus();
      }
      case 'insert': {
        const [model, selection] = [view.getModel(), view.getSelection()];
        if (!model || !selection) return;
        const { also } = message;
        const place = also && model.getPositionAt(also.at);
        view.pushUndoStop();
        view.executeEdits('insert', [
          { range: selection, text: message.text, forceMoveMarkers: true },
          ...(place
            ? [
                {
                  range: {
                    startLineNumber: place.lineNumber,
                    startColumn: place.column,
                    endLineNumber: place.lineNumber,
                    endColumn: place.column,
                  },
                  text: also.text,
                },
              ]
            : []),
        ]);
        view.pushUndoStop();
        return focus();
      }
      case 'color':
        return setTheme(message.colors, message.dark);
      case 'focus':
        return focus();
      case 'open':
        return; // It came first and has made this editor.
    }
  };
}
